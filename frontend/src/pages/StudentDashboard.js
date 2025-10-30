import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LogOut, Store, Clock, Users, Ticket, QrCode, AlertCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const WS_URL = BACKEND_URL.replace('https://', 'wss://').replace('http://', 'ws://');

const StudentDashboard = ({ user, setUser }) => {
  const [shops, setShops] = useState([]);
  const [myTokens, setMyTokens] = useState([]);
  const [selectedShop, setSelectedShop] = useState(null);
  const [queueStats, setQueueStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [showQRDialog, setShowQRDialog] = useState(false);
  const [selectedToken, setSelectedToken] = useState(null);
  const audioRef = useRef(null);
  const wsConnections = useRef({});

  useEffect(() => {
    fetchShops();
    fetchMyTokens();
    
    // Create audio element
    audioRef.current = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZijYIF2m98OScTgwOUKjk77pnHAU7k9jyyXksBS...');
  }, []);

  useEffect(() => {
    // Setup WebSocket connections for active tokens
    myTokens.forEach(token => {
      if (['waiting', 'called'].includes(token.status) && !wsConnections.current[token.shop_id]) {
        connectWebSocket(token.shop_id);
      }
    });

    return () => {
      // Cleanup WebSocket connections
      Object.values(wsConnections.current).forEach(ws => ws.close());
    };
  }, [myTokens]);

  const connectWebSocket = (shopId) => {
    const ws = new WebSocket(`${WS_URL}/ws/queue/${shopId}`);
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      if (data.type === 'token_called' && data.student_id === user.id) {
        // Play alert sound
        if (audioRef.current) {
          audioRef.current.play().catch(() => {});
        }
        
        toast.success("Your turn is near!", {
          description: `Token #${data.token_number} has been called!`,
          duration: 10000,
        });
        
        fetchMyTokens();
      } else if (data.type === 'token_completed' || data.type === 'new_token') {
        fetchMyTokens();
      }
    };
    
    ws.onerror = () => {
      console.error('WebSocket error for shop:', shopId);
    };
    
    wsConnections.current[shopId] = ws;
  };

  const fetchShops = async () => {
    try {
      const response = await axios.get(`${API}/shops`);
      setShops(response.data);
      
      // Fetch queue stats for each shop
      for (const shop of response.data) {
        fetchQueueStats(shop.id);
      }
    } catch (error) {
      toast.error('Failed to load shops');
    }
  };

  const fetchMyTokens = async () => {
    try {
      const response = await axios.get(`${API}/tokens/my-tokens`);
      setMyTokens(response.data);
    } catch (error) {
      toast.error('Failed to load your tokens');
    }
  };

  const fetchQueueStats = async (shopId) => {
    try {
      const response = await axios.get(`${API}/queue/stats/${shopId}`);
      setQueueStats(prev => ({ ...prev, [shopId]: response.data }));
    } catch (error) {
      console.error('Failed to fetch queue stats');
    }
  };

  const generateToken = async (shopId) => {
    setLoading(true);
    try {
      const response = await axios.post(`${API}/tokens`, { shop_id: shopId });
      toast.success('Token generated successfully!');
      fetchMyTokens();
      fetchQueueStats(shopId);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to generate token');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  const getStatusBadge = (status) => {
    const variants = {
      waiting: { color: 'bg-yellow-100 text-yellow-800', label: 'Waiting' },
      called: { color: 'bg-blue-100 text-blue-800 pulse-glow', label: 'Called!' },
      serving: { color: 'bg-green-100 text-green-800', label: 'Serving' },
      completed: { color: 'bg-gray-100 text-gray-800', label: 'Completed' },
      cancelled: { color: 'bg-red-100 text-red-800', label: 'Cancelled' }
    };
    const variant = variants[status] || variants.waiting;
    return <Badge className={variant.color}>{variant.label}</Badge>;
  };

  const activeTokens = myTokens.filter(t => ['waiting', 'called', 'serving'].includes(t.status));
  const pastTokens = myTokens.filter(t => ['completed', 'cancelled'].includes(t.status));

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-lg border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900" style={{ fontFamily: 'Space Grotesk' }}>
              QueuEase
            </h1>
            <p className="text-sm text-gray-600">Welcome, {user.name}</p>
          </div>
          <Button variant="outline" onClick={handleLogout} data-testid="logout-button">
            <LogOut className="w-4 h-4 mr-2" />
            Logout
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Active Tokens Section */}
        {activeTokens.length > 0 && (
          <div className="mb-8">
            <h2 className="text-2xl font-semibold mb-4" style={{ fontFamily: 'Space Grotesk' }}>
              Your Active Tokens
            </h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeTokens.map(token => (
                <Card key={token.id} className={`token-card ${token.status === 'called' ? 'border-2 border-blue-500' : ''}`} data-testid={`active-token-${token.id}`}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xl">Token #{token.token_number}</CardTitle>
                      {getStatusBadge(token.status)}
                    </div>
                    <CardDescription>{token.shop_name}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Queue Position:</span>
                        <span className="font-semibold">{queueStats[token.shop_id]?.queue_length || 0} ahead</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Est. Wait:</span>
                        <span className="font-semibold">{queueStats[token.shop_id]?.estimated_wait_minutes || 0} min</span>
                      </div>
                      <Button 
                        className="w-full mt-4 bg-gradient-to-r from-blue-600 to-indigo-600"
                        onClick={() => { setSelectedToken(token); setShowQRDialog(true); }}
                        data-testid={`show-qr-button-${token.id}`}
                      >
                        <QrCode className="w-4 h-4 mr-2" />
                        Show QR Code
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Available Shops */}
        <div>
          <h2 className="text-2xl font-semibold mb-4" style={{ fontFamily: 'Space Grotesk' }}>
            Available Shops
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {shops.map(shop => {
              const hasActiveToken = activeTokens.some(t => t.shop_id === shop.id);
              const stats = queueStats[shop.id] || {};
              
              return (
                <Card key={shop.id} className="hover:shadow-lg smooth-transition" data-testid={`shop-card-${shop.id}`}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center space-x-2">
                        <Store className="w-5 h-5" />
                        <span>{shop.name}</span>
                      </CardTitle>
                      <Badge className={shop.status === 'open' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}>
                        {shop.status}
                      </Badge>
                    </div>
                    <CardDescription>{shop.description}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex items-center space-x-2 text-sm text-gray-600">
                        <Clock className="w-4 h-4" />
                        <span>~{shop.average_wait_time} min per person</span>
                      </div>
                      <div className="flex items-center space-x-2 text-sm text-gray-600">
                        <Users className="w-4 h-4" />
                        <span>{stats.queue_length || 0} people in queue</span>
                      </div>
                      <div className="flex items-center space-x-2 text-sm text-gray-600">
                        <Ticket className="w-4 h-4" />
                        <span>Current Token: #{stats.current_token || 0}</span>
                      </div>
                      
                      <Button
                        className="w-full mt-4 bg-gradient-to-r from-blue-600 to-indigo-600"
                        onClick={() => generateToken(shop.id)}
                        disabled={loading || hasActiveToken || shop.status !== 'open'}
                        data-testid={`generate-token-button-${shop.id}`}
                      >
                        {hasActiveToken ? 'Already in Queue' : 'Get Token'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Past Tokens */}
        {pastTokens.length > 0 && (
          <div className="mt-8">
            <h2 className="text-2xl font-semibold mb-4" style={{ fontFamily: 'Space Grotesk' }}>
              History
            </h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pastTokens.slice(0, 6).map(token => (
                <Card key={token.id} className="opacity-75">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">Token #{token.token_number}</CardTitle>
                      {getStatusBadge(token.status)}
                    </div>
                    <CardDescription>{token.shop_name}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* QR Code Dialog */}
      <Dialog open={showQRDialog} onOpenChange={setShowQRDialog}>
        <DialogContent className="sm:max-w-md" data-testid="qr-dialog">
          <DialogHeader>
            <DialogTitle>Your Token QR Code</DialogTitle>
            <DialogDescription>
              Show this QR code at the counter when it's your turn
            </DialogDescription>
          </DialogHeader>
          {selectedToken && (
            <div className="flex flex-col items-center space-y-4 py-4">
              <div className="p-6 bg-white rounded-lg shadow-lg">
                <QRCodeSVG 
                  value={selectedToken.qr_data} 
                  size={256}
                  level="H"
                  data-testid="qr-code-svg"
                />
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold" style={{ fontFamily: 'Space Grotesk' }}>
                  Token #{selectedToken.token_number}
                </p>
                <p className="text-sm text-gray-600">{selectedToken.shop_name}</p>
                <div className="mt-2">
                  {getStatusBadge(selectedToken.status)}
                </div>
              </div>
              {selectedToken.status === 'called' && (
                <div className="flex items-center space-x-2 text-blue-600 font-medium">
                  <AlertCircle className="w-5 h-5" />
                  <span>Your turn is ready! Please proceed to counter</span>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StudentDashboard;
