import requests
import sys
import json
from datetime import datetime

class QueuEaseAPITester:
    def __init__(self, base_url="https://tokenflow-2.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tokens = {}  # Store tokens for different roles
        self.users = {}   # Store user data
        self.shops = []   # Store created shops
        self.test_tokens = []  # Store generated tokens
        self.tests_run = 0
        self.tests_passed = 0

    def run_test(self, name, method, endpoint, expected_status, data=None, headers=None, role=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}"
        test_headers = {'Content-Type': 'application/json'}
        
        # Add auth token if role specified
        if role and role in self.tokens:
            test_headers['Authorization'] = f'Bearer {self.tokens[role]}'
        elif headers:
            test_headers.update(headers)

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=test_headers, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=test_headers, timeout=10)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=test_headers, timeout=10)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    return success, response.json()
                except:
                    return success, {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_detail = response.json()
                    print(f"   Error: {error_detail}")
                except:
                    print(f"   Response: {response.text}")
                return False, {}

        except requests.exceptions.Timeout:
            print(f"❌ Failed - Request timeout")
            return False, {}
        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False, {}

    def test_user_registration(self):
        """Test user registration for all roles"""
        print("\n" + "="*50)
        print("TESTING USER REGISTRATION")
        print("="*50)
        
        roles = ['student', 'shop', 'admin']
        for role in roles:
            user_data = {
                "email": f"test_{role}@college.edu",
                "password": "TestPass123!",
                "name": f"Test {role.title()}",
                "role": role
            }
            
            success, response = self.run_test(
                f"Register {role}",
                "POST",
                "auth/register",
                200,
                data=user_data
            )
            
            if success and 'access_token' in response:
                self.tokens[role] = response['access_token']
                self.users[role] = response['user']
                print(f"   ✅ {role} token stored")
            else:
                print(f"   ❌ Failed to get {role} token")
                return False
        
        return True

    def test_user_login(self):
        """Test user login for all roles"""
        print("\n" + "="*50)
        print("TESTING USER LOGIN")
        print("="*50)
        
        roles = ['student', 'shop', 'admin']
        for role in roles:
            login_data = {
                "email": f"test_{role}@college.edu",
                "password": "TestPass123!"
            }
            
            success, response = self.run_test(
                f"Login {role}",
                "POST",
                "auth/login",
                200,
                data=login_data
            )
            
            if success and 'access_token' in response:
                # Update token in case it's different
                self.tokens[role] = response['access_token']
                print(f"   ✅ {role} login successful")
            else:
                print(f"   ❌ {role} login failed")
        
        return True

    def test_auth_me(self):
        """Test /auth/me endpoint for all roles"""
        print("\n" + "="*50)
        print("TESTING AUTH/ME ENDPOINT")
        print("="*50)
        
        for role in ['student', 'shop', 'admin']:
            success, response = self.run_test(
                f"Get {role} profile",
                "GET",
                "auth/me",
                200,
                role=role
            )
            
            if success and response.get('role') == role:
                print(f"   ✅ {role} profile correct")
            else:
                print(f"   ❌ {role} profile incorrect")

    def test_shop_management(self):
        """Test shop creation and management"""
        print("\n" + "="*50)
        print("TESTING SHOP MANAGEMENT")
        print("="*50)
        
        # Test shop creation (admin only)
        shop_data = {
            "name": "Test Canteen",
            "description": "Test canteen for API testing",
            "location": "Test Building"
        }
        
        success, response = self.run_test(
            "Create shop (admin)",
            "POST",
            "shops",
            200,
            data=shop_data,
            role='admin'
        )
        
        if success and 'id' in response:
            self.shops.append(response)
            print(f"   ✅ Shop created with ID: {response['id']}")
        else:
            print("   ❌ Failed to create shop")
            return False
        
        # Test shop creation with non-admin (should fail)
        success, response = self.run_test(
            "Create shop (student - should fail)",
            "POST",
            "shops",
            403,
            data=shop_data,
            role='student'
        )
        
        # Test get all shops
        success, response = self.run_test(
            "Get all shops",
            "GET",
            "shops",
            200
        )
        
        if success and isinstance(response, list) and len(response) > 0:
            print(f"   ✅ Retrieved {len(response)} shops")
        else:
            print("   ❌ Failed to get shops")
        
        # Test get specific shop
        if self.shops:
            shop_id = self.shops[0]['id']
            success, response = self.run_test(
                "Get specific shop",
                "GET",
                f"shops/{shop_id}",
                200
            )
            
            if success and response.get('id') == shop_id:
                print(f"   ✅ Retrieved shop details")
            else:
                print("   ❌ Failed to get shop details")
        
        return True

    def test_token_generation(self):
        """Test token generation and management"""
        print("\n" + "="*50)
        print("TESTING TOKEN GENERATION")
        print("="*50)
        
        if not self.shops:
            print("❌ No shops available for token generation")
            return False
        
        shop_id = self.shops[0]['id']
        
        # Test token generation (student)
        token_data = {"shop_id": shop_id}
        
        success, response = self.run_test(
            "Generate token (student)",
            "POST",
            "tokens",
            200,
            data=token_data,
            role='student'
        )
        
        if success and 'id' in response:
            self.test_tokens.append(response)
            print(f"   ✅ Token generated: #{response['token_number']}")
            print(f"   QR Data: {response.get('qr_data', 'N/A')}")
        else:
            print("   ❌ Failed to generate token")
            return False
        
        # Test duplicate token generation (should fail)
        success, response = self.run_test(
            "Generate duplicate token (should fail)",
            "POST",
            "tokens",
            400,
            data=token_data,
            role='student'
        )
        
        # Test token generation by non-student (should fail)
        success, response = self.run_test(
            "Generate token (admin - should fail)",
            "POST",
            "tokens",
            403,
            data=token_data,
            role='admin'
        )
        
        return True

    def test_token_management(self):
        """Test token management operations"""
        print("\n" + "="*50)
        print("TESTING TOKEN MANAGEMENT")
        print("="*50)
        
        # Test get my tokens (student)
        success, response = self.run_test(
            "Get my tokens (student)",
            "GET",
            "tokens/my-tokens",
            200,
            role='student'
        )
        
        if success and isinstance(response, list):
            print(f"   ✅ Retrieved {len(response)} tokens for student")
        else:
            print("   ❌ Failed to get student tokens")
        
        # Test get shop tokens (shop role)
        if self.shops:
            shop_id = self.shops[0]['id']
            success, response = self.run_test(
                "Get shop tokens (shop)",
                "GET",
                f"tokens/shop/{shop_id}",
                200,
                role='shop'
            )
            
            if success and isinstance(response, list):
                print(f"   ✅ Retrieved {len(response)} tokens for shop")
            else:
                print("   ❌ Failed to get shop tokens")
        
        # Test call token
        if self.test_tokens:
            token_id = self.test_tokens[0]['id']
            success, response = self.run_test(
                "Call token (shop)",
                "POST",
                f"tokens/{token_id}/call",
                200,
                role='shop'
            )
            
            if success:
                print("   ✅ Token called successfully")
            else:
                print("   ❌ Failed to call token")

    def test_qr_scanning(self):
        """Test QR code scanning"""
        print("\n" + "="*50)
        print("TESTING QR CODE SCANNING")
        print("="*50)
        
        if not self.test_tokens:
            print("❌ No tokens available for QR scanning")
            return False
        
        qr_data = self.test_tokens[0].get('qr_data')
        if not qr_data:
            print("❌ No QR data available")
            return False
        
        success, response = self.run_test(
            "Scan QR code (shop)",
            "POST",
            f"tokens/scan/{qr_data}",
            200,
            role='shop'
        )
        
        if success:
            print("   ✅ QR code scanned successfully")
            print(f"   Token marked as completed")
        else:
            print("   ❌ Failed to scan QR code")

    def test_queue_stats(self):
        """Test queue statistics"""
        print("\n" + "="*50)
        print("TESTING QUEUE STATISTICS")
        print("="*50)
        
        if not self.shops:
            print("❌ No shops available for queue stats")
            return False
        
        shop_id = self.shops[0]['id']
        success, response = self.run_test(
            "Get queue stats",
            "GET",
            f"queue/stats/{shop_id}",
            200
        )
        
        if success and 'queue_length' in response:
            print(f"   ✅ Queue stats retrieved")
            print(f"   Queue length: {response['queue_length']}")
            print(f"   Current token: {response['current_token']}")
            print(f"   Estimated wait: {response['estimated_wait_minutes']} min")
        else:
            print("   ❌ Failed to get queue stats")

    def test_admin_endpoints(self):
        """Test admin-specific endpoints"""
        print("\n" + "="*50)
        print("TESTING ADMIN ENDPOINTS")
        print("="*50)
        
        # Test get all users (admin only)
        success, response = self.run_test(
            "Get all users (admin)",
            "GET",
            "admin/users",
            200,
            role='admin'
        )
        
        if success and isinstance(response, list):
            print(f"   ✅ Retrieved {len(response)} users")
        else:
            print("   ❌ Failed to get users")
        
        # Test get admin stats
        success, response = self.run_test(
            "Get admin stats",
            "GET",
            "admin/stats",
            200,
            role='admin'
        )
        
        if success and 'total_users' in response:
            print(f"   ✅ Admin stats retrieved")
            print(f"   Total users: {response['total_users']}")
            print(f"   Total shops: {response['total_shops']}")
            print(f"   Total tokens: {response['total_tokens_generated']}")
            print(f"   Active tokens: {response['active_tokens']}")
        else:
            print("   ❌ Failed to get admin stats")
        
        # Test admin access with non-admin (should fail)
        success, response = self.run_test(
            "Get users (student - should fail)",
            "GET",
            "admin/users",
            403,
            role='student'
        )

    def test_unauthorized_access(self):
        """Test unauthorized access scenarios"""
        print("\n" + "="*50)
        print("TESTING UNAUTHORIZED ACCESS")
        print("="*50)
        
        # Test access without token
        success, response = self.run_test(
            "Access protected endpoint without token",
            "GET",
            "auth/me",
            401
        )
        
        # Test access with invalid token
        invalid_headers = {'Authorization': 'Bearer invalid_token_here'}
        success, response = self.run_test(
            "Access with invalid token",
            "GET",
            "auth/me",
            401,
            headers=invalid_headers
        )

def main():
    print("🚀 Starting QueuEase API Testing...")
    print(f"Testing against: https://tokenflow-2.preview.emergentagent.com")
    
    tester = QueuEaseAPITester()
    
    # Run all tests in sequence
    try:
        # Basic auth tests
        if not tester.test_user_registration():
            print("❌ Registration tests failed, stopping")
            return 1
        
        tester.test_user_login()
        tester.test_auth_me()
        tester.test_unauthorized_access()
        
        # Shop management tests
        if not tester.test_shop_management():
            print("❌ Shop management tests failed, stopping")
            return 1
        
        # Token management tests
        if not tester.test_token_generation():
            print("❌ Token generation tests failed, stopping")
            return 1
        
        tester.test_token_management()
        tester.test_qr_scanning()
        tester.test_queue_stats()
        
        # Admin tests
        tester.test_admin_endpoints()
        
    except Exception as e:
        print(f"❌ Test execution failed: {str(e)}")
        return 1
    
    # Print final results
    print("\n" + "="*60)
    print("FINAL TEST RESULTS")
    print("="*60)
    print(f"📊 Tests passed: {tester.tests_passed}/{tester.tests_run}")
    success_rate = (tester.tests_passed / tester.tests_run * 100) if tester.tests_run > 0 else 0
    print(f"📈 Success rate: {success_rate:.1f}%")
    
    if success_rate >= 80:
        print("🎉 Backend API testing completed successfully!")
        return 0
    else:
        print("⚠️  Backend API testing completed with issues")
        return 1

if __name__ == "__main__":
    sys.exit(main())