from fastapi import FastAPI, APIRouter, HTTPException, Depends, WebSocket, WebSocketDisconnect, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional, Dict, Set
import uuid
from datetime import datetime, timezone, timedelta
import jwt
from passlib.context import CryptContext
import qrcode
import io
import base64
from enum import Enum

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Security
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()
SECRET_KEY = os.environ.get('JWT_SECRET_KEY', 'your-secret-key-change-in-production')
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 hours

# Create the main app
app = FastAPI()
api_router = APIRouter(prefix="/api")

# Enums
class UserRole(str, Enum):
    STUDENT = "student"
    SHOP = "shop"
    ADMIN = "admin"

class TokenStatus(str, Enum):
    WAITING = "waiting"
    CALLED = "called"
    SERVING = "serving"
    COMPLETED = "completed"
    CANCELLED = "cancelled"

class ShopStatus(str, Enum):
    OPEN = "open"
    CLOSED = "closed"
    BUSY = "busy"

# Models
class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: EmailStr
    name: str
    role: UserRole
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    shop_id: Optional[str] = None  # Only for shop role

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    name: str
    role: UserRole

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str
    user: User

class Shop(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str
    location: str
    status: ShopStatus = ShopStatus.OPEN
    current_token: int = 0
    average_wait_time: int = 5  # minutes
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ShopCreate(BaseModel):
    name: str
    description: str
    location: str

class QueueToken(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    token_number: int
    shop_id: str
    shop_name: str
    student_id: str
    student_name: str
    status: TokenStatus = TokenStatus.WAITING
    qr_data: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    called_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None

class QueueTokenCreate(BaseModel):
    shop_id: str

# Password utilities
def verify_password(plain_password, hashed_password):
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password):
    return pwd_context.hash(password)

# JWT utilities
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid authentication")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.JWTError:
        raise HTTPException(status_code=401, detail="Could not validate credentials")
    
    user_doc = await db.users.find_one({"id": user_id}, {"_id": 0})
    if user_doc is None:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user_doc)

# QR Code generation
def generate_qr_code(data: str) -> str:
    qr = qrcode.QRCode(version=1, box_size=10, border=5)
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")
    
    buffer = io.BytesIO()
    img.save(buffer, format='PNG')
    buffer.seek(0)
    img_str = base64.b64encode(buffer.getvalue()).decode()
    return f"data:image/png;base64,{img_str}"

# WebSocket connection manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, Set[WebSocket]] = {}  # shop_id -> set of websockets

    async def connect(self, websocket: WebSocket, shop_id: str):
        await websocket.accept()
        if shop_id not in self.active_connections:
            self.active_connections[shop_id] = set()
        self.active_connections[shop_id].add(websocket)

    def disconnect(self, websocket: WebSocket, shop_id: str):
        if shop_id in self.active_connections:
            self.active_connections[shop_id].discard(websocket)
            if not self.active_connections[shop_id]:
                del self.active_connections[shop_id]

    async def broadcast_to_shop(self, shop_id: str, message: dict):
        if shop_id in self.active_connections:
            disconnected = set()
            for connection in self.active_connections[shop_id]:
                try:
                    await connection.send_json(message)
                except:
                    disconnected.add(connection)
            
            for conn in disconnected:
                self.active_connections[shop_id].discard(conn)

manager = ConnectionManager()

# Auth endpoints
@api_router.post("/auth/register", response_model=Token)
async def register(user_data: UserCreate):
    # Check if user exists
    existing_user = await db.users.find_one({"email": user_data.email})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Create user
    hashed_password = get_password_hash(user_data.password)
    user = User(
        email=user_data.email,
        name=user_data.name,
        role=user_data.role
    )
    
    user_doc = user.model_dump()
    user_doc['created_at'] = user_doc['created_at'].isoformat()
    user_doc['password'] = hashed_password
    
    await db.users.insert_one(user_doc)
    
    # Create access token
    access_token = create_access_token(
        data={"sub": user.id},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    
    return Token(access_token=access_token, token_type="bearer", user=user)

@api_router.post("/auth/login", response_model=Token)
async def login(credentials: UserLogin):
    user_doc = await db.users.find_one({"email": credentials.email})
    if not user_doc or not verify_password(credentials.password, user_doc['password']):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    
    user_doc.pop('password')
    if isinstance(user_doc['created_at'], str):
        user_doc['created_at'] = datetime.fromisoformat(user_doc['created_at'])
    
    user = User(**user_doc)
    
    access_token = create_access_token(
        data={"sub": user.id},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    
    return Token(access_token=access_token, token_type="bearer", user=user)

@api_router.get("/auth/me", response_model=User)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user

# Shop endpoints
@api_router.post("/shops", response_model=Shop)
async def create_shop(shop_data: ShopCreate, current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only admins can create shops")
    
    shop = Shop(**shop_data.model_dump())
    shop_doc = shop.model_dump()
    shop_doc['created_at'] = shop_doc['created_at'].isoformat()
    
    await db.shops.insert_one(shop_doc)
    return shop

@api_router.get("/shops", response_model=List[Shop])
async def get_shops():
    shops = await db.shops.find({}, {"_id": 0}).to_list(1000)
    for shop in shops:
        if isinstance(shop['created_at'], str):
            shop['created_at'] = datetime.fromisoformat(shop['created_at'])
    return shops

@api_router.get("/shops/{shop_id}", response_model=Shop)
async def get_shop(shop_id: str):
    shop = await db.shops.find_one({"id": shop_id}, {"_id": 0})
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    if isinstance(shop['created_at'], str):
        shop['created_at'] = datetime.fromisoformat(shop['created_at'])
    return Shop(**shop)

@api_router.put("/shops/{shop_id}/status")
async def update_shop_status(shop_id: str, status: ShopStatus, current_user: User = Depends(get_current_user)):
    if current_user.role not in [UserRole.ADMIN, UserRole.SHOP]:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    result = await db.shops.update_one({"id": shop_id}, {"$set": {"status": status}})
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Shop not found")
    
    await manager.broadcast_to_shop(shop_id, {"type": "shop_status_update", "status": status})
    return {"message": "Shop status updated"}

# Queue Token endpoints
@api_router.post("/tokens", response_model=QueueToken)
async def create_token(token_data: QueueTokenCreate, current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.STUDENT:
        raise HTTPException(status_code=403, detail="Only students can generate tokens")
    
    # Get shop
    shop = await db.shops.find_one({"id": token_data.shop_id}, {"_id": 0})
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    
    # Check if user already has an active token for this shop
    existing_token = await db.tokens.find_one({
        "shop_id": token_data.shop_id,
        "student_id": current_user.id,
        "status": {"$in": [TokenStatus.WAITING, TokenStatus.CALLED, TokenStatus.SERVING]}
    })
    
    if existing_token:
        raise HTTPException(status_code=400, detail="You already have an active token for this shop")
    
    # Increment shop's current token
    new_token_number = shop['current_token'] + 1
    await db.shops.update_one(
        {"id": token_data.shop_id},
        {"$set": {"current_token": new_token_number}}
    )
    
    # Create token
    token = QueueToken(
        token_number=new_token_number,
        shop_id=token_data.shop_id,
        shop_name=shop['name'],
        student_id=current_user.id,
        student_name=current_user.name,
        qr_data=f"token:{token_data.shop_id}:{new_token_number}:{current_user.id}"
    )
    
    # Generate QR code
    qr_image = generate_qr_code(token.qr_data)
    
    token_doc = token.model_dump()
    token_doc['created_at'] = token_doc['created_at'].isoformat()
    token_doc['qr_image'] = qr_image
    
    await db.tokens.insert_one(token_doc)
    
    # Broadcast to shop websockets
    queue_count = await db.tokens.count_documents({
        "shop_id": token_data.shop_id,
        "status": {"$in": [TokenStatus.WAITING, TokenStatus.CALLED]}
    })
    
    await manager.broadcast_to_shop(token_data.shop_id, {
        "type": "new_token",
        "token_number": new_token_number,
        "queue_count": queue_count
    })
    
    return token

@api_router.get("/tokens/my-tokens", response_model=List[QueueToken])
async def get_my_tokens(current_user: User = Depends(get_current_user)):
    tokens = await db.tokens.find(
        {"student_id": current_user.id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    for token in tokens:
        if isinstance(token['created_at'], str):
            token['created_at'] = datetime.fromisoformat(token['created_at'])
        if token.get('called_at') and isinstance(token['called_at'], str):
            token['called_at'] = datetime.fromisoformat(token['called_at'])
        if token.get('completed_at') and isinstance(token['completed_at'], str):
            token['completed_at'] = datetime.fromisoformat(token['completed_at'])
    
    return tokens

@api_router.get("/tokens/shop/{shop_id}", response_model=List[QueueToken])
async def get_shop_tokens(shop_id: str, current_user: User = Depends(get_current_user)):
    if current_user.role not in [UserRole.SHOP, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    tokens = await db.tokens.find(
        {"shop_id": shop_id, "status": {"$in": [TokenStatus.WAITING, TokenStatus.CALLED, TokenStatus.SERVING]}},
        {"_id": 0}
    ).sort("token_number", 1).to_list(1000)
    
    for token in tokens:
        if isinstance(token['created_at'], str):
            token['created_at'] = datetime.fromisoformat(token['created_at'])
        if token.get('called_at') and isinstance(token['called_at'], str):
            token['called_at'] = datetime.fromisoformat(token['called_at'])
    
    return tokens

@api_router.post("/tokens/{token_id}/call")
async def call_token(token_id: str, current_user: User = Depends(get_current_user)):
    if current_user.role not in [UserRole.SHOP, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    token = await db.tokens.find_one({"id": token_id})
    if not token:
        raise HTTPException(status_code=404, detail="Token not found")
    
    await db.tokens.update_one(
        {"id": token_id},
        {"$set": {"status": TokenStatus.CALLED, "called_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    await manager.broadcast_to_shop(token['shop_id'], {
        "type": "token_called",
        "token_id": token_id,
        "token_number": token['token_number'],
        "student_id": token['student_id']
    })
    
    return {"message": "Token called"}

@api_router.post("/tokens/scan/{qr_data}")
async def scan_token(qr_data: str, current_user: User = Depends(get_current_user)):
    if current_user.role not in [UserRole.SHOP, UserRole.ADMIN]:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    # Parse QR data: token:shop_id:token_number:student_id
    try:
        parts = qr_data.split(':')
        if len(parts) != 4 or parts[0] != 'token':
            raise ValueError("Invalid QR code format")
        
        shop_id, token_number, student_id = parts[1], int(parts[2]), parts[3]
    except:
        raise HTTPException(status_code=400, detail="Invalid QR code")
    
    token = await db.tokens.find_one({
        "shop_id": shop_id,
        "token_number": token_number,
        "student_id": student_id
    })
    
    if not token:
        raise HTTPException(status_code=404, detail="Token not found")
    
    if token['status'] == TokenStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Token already completed")
    
    await db.tokens.update_one(
        {"id": token['id']},
        {"$set": {"status": TokenStatus.COMPLETED, "completed_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    queue_count = await db.tokens.count_documents({
        "shop_id": shop_id,
        "status": {"$in": [TokenStatus.WAITING, TokenStatus.CALLED]}
    })
    
    await manager.broadcast_to_shop(shop_id, {
        "type": "token_completed",
        "token_id": token['id'],
        "queue_count": queue_count
    })
    
    return {"message": "Token marked as completed", "token": token}

@api_router.get("/queue/stats/{shop_id}")
async def get_queue_stats(shop_id: str):
    waiting_count = await db.tokens.count_documents({
        "shop_id": shop_id,
        "status": {"$in": [TokenStatus.WAITING, TokenStatus.CALLED]}
    })
    
    shop = await db.shops.find_one({"id": shop_id})
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    
    estimated_wait = waiting_count * shop.get('average_wait_time', 5)
    
    return {
        "queue_length": waiting_count,
        "current_token": shop.get('current_token', 0),
        "estimated_wait_minutes": estimated_wait
    }

# WebSocket endpoint
@app.websocket("/ws/queue/{shop_id}")
async def websocket_queue(websocket: WebSocket, shop_id: str):
    await manager.connect(websocket, shop_id)
    try:
        while True:
            data = await websocket.receive_text()
            # Keep connection alive
    except WebSocketDisconnect:
        manager.disconnect(websocket, shop_id)

# Admin endpoints
@api_router.get("/admin/users", response_model=List[User])
async def get_all_users(current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    users = await db.users.find({}, {"_id": 0, "password": 0}).to_list(1000)
    for user in users:
        if isinstance(user['created_at'], str):
            user['created_at'] = datetime.fromisoformat(user['created_at'])
    return users

@api_router.get("/admin/stats")
async def get_admin_stats(current_user: User = Depends(get_current_user)):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    total_users = await db.users.count_documents({})
    total_shops = await db.shops.count_documents({})
    total_tokens = await db.tokens.count_documents({})
    active_tokens = await db.tokens.count_documents({"status": {"$in": [TokenStatus.WAITING, TokenStatus.CALLED, TokenStatus.SERVING]}})
    
    return {
        "total_users": total_users,
        "total_shops": total_shops,
        "total_tokens_generated": total_tokens,
        "active_tokens": active_tokens
    }

# Include router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
