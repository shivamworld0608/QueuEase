import { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { LogOut, QrCode, Users, Clock, PhoneCall } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const WS_URL = BACKEND_URL.replace('https://', 'wss://').replace('http://', 'ws://');

const ShopDashboard = ({ user, setUser }) => {
  const [shops, setShops] = useState([]);
  const [selectedShop, setSelectedShop] = useState(null);
  const [queueTokens, setQueueTokens] = useState([]);
  const [queueStats, setQueueStats] = useState({});
  const [qrInput, setQrInput] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchShops();
  }, []);

  useEffect(() => {
    if (selectedShop) {
      fetchQueueTokens(selectedShop.id);
      fetchQueueStats(selectedShop.id);
      
      // Setup WebSocket
      const ws = new WebSocket(`${WS_URL}/ws/queue/${selectedShop.id}`);
      ws.onmessage = () => {
        fetchQueueTokens(selectedShop.id);
        fetchQueueStats(selectedShop.id);
      };
      
      const interval = setInterval(() => {
        fetchQueueTokens(selectedShop.id);
        fetchQueueStats(selectedShop.id);
      }, 10000);
      
      return () => {
        ws.close();
        clearInterval(interval);
      };
    }
  }, [selectedShop]);

  const fetchShops = async () => {
    try {
      const response = await axios.get(`${API}/shops`);
      setShops(response.data);
      if (response.data.length > 0) {
        setSelectedShop(response.data[0]);
      }
    } catch (error) {
      toast.error('Failed to load shops');
    }
  };

  const fetchQueueTokens = async (shopId) => {
    try {
      const response = await axios.get(`${API}/tokens/shop/${shopId}`);
      setQueueTokens(response.data);
    } catch (error) {
      console.error('Failed to fetch queue');
    }
  };

  const fetchQueueStats = async (shopId) => {
    try {
      const response = await axios.get(`${API}/queue/stats/${shopId}`);
      setQueueStats(response.data);
    } catch (error) {
      console.error('Failed to fetch stats');
    }
  };

  const callNextToken = async () => {
    const nextToken = queueTokens.find(t => t.status === 'waiting');
    if (!nextToken) {
      toast.error('No tokens waiting in queue');
      return;
    }

    try {
      await axios.post(`${API}/tokens/${nextToken.id}/call`);
      toast.success(`Token #${nextToken.token_number} called!`);
      fetchQueueTokens(selectedShop.id);
    } catch (error) {
      toast.error('Failed to call token');
    }
  };

  const scanQRCode = async () => {
    if (!qrInput.trim()) {
      toast.error('Please enter QR code data');
      return;
    }

    setLoading(true);
    try {
      await axios.post(`${API}/tokens/scan/${qrInput}`);
      toast.success('Token marked as completed!');
      setQrInput('');
      fetchQueueTokens(selectedShop.id);
      fetchQueueStats(selectedShop.id);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Invalid QR code');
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
      called: { color: 'bg-blue-100 text-blue-800', label: 'Called' },
      serving: { color: 'bg-green-100 text-green-800', label: 'Serving' }
    };
    const variant = variants[status] || variants.waiting;
    return <Badge className={variant.color}>{variant.label}</Badge>;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-lg border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900" style={{ fontFamily: 'Space Grotesk' }}>
              Shop Dashboard
            </h1>
            <p className="text-sm text-gray-600">Manage your queue - {user.name}</p>
          </div>
          <Button variant="outline" onClick={handleLogout} data-testid="logout-button">
            <LogOut className="w-4 h-4 mr-2" />
            Logout
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Shop Selector */}
        {shops.length > 1 && (
          <div className="mb-6">
            <select 
              className="px-4 py-2 border rounded-lg"
              value={selectedShop?.id}
              onChange={(e) => setSelectedShop(shops.find(s => s.id === e.target.value))}
              data-testid="shop-selector"
            >
              {shops.map(shop => (
                <option key={shop.id} value={shop.id}>{shop.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid md:grid-cols-3 gap-6 mb-8">
          <Card data-testid="queue-length-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Users className="w-5 h-5 text-blue-600" />
                <span>Queue Length</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">{queueStats.queue_length || 0}</p>
              <p className="text-sm text-gray-600">People waiting</p>
            </CardContent>
          </Card>

          <Card data-testid="current-token-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Clock className="w-5 h-5 text-green-600" />
                <span>Current Token</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">#{queueStats.current_token || 0}</p>
              <p className="text-sm text-gray-600">Last issued</p>
            </CardContent>
          </Card>

          <Card data-testid="est-wait-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Clock className="w-5 h-5 text-purple-600" />
                <span>Est. Wait Time</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">{queueStats.estimated_wait_minutes || 0}</p>
              <p className="text-sm text-gray-600">Minutes</p>
            </CardContent>
          </Card>
        </div>

        {/* Action Cards */}
        <div className="grid md:grid-cols-2 gap-6 mb-8">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <PhoneCall className="w-5 h-5" />
                <span>Call Next</span>
              </CardTitle>
              <CardDescription>Call the next person in queue</CardDescription>
            </CardHeader>
            <CardContent>
              <Button 
                onClick={callNextToken}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600"
                data-testid="call-next-button"
              >
                Call Next Token
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <QrCode className="w-5 h-5" />
                <span>Scan QR Code</span>
              </CardTitle>
              <CardDescription>Mark token as completed</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Input 
                placeholder="Paste QR code data here"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && scanQRCode()}
                data-testid="qr-input"
              />
              <Button 
                onClick={scanQRCode}
                disabled={loading}
                className="w-full bg-gradient-to-r from-green-600 to-emerald-600"
                data-testid="scan-qr-button"
              >
                {loading ? 'Scanning...' : 'Scan & Complete'}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Queue List */}
        <Card>
          <CardHeader>
            <CardTitle>Current Queue</CardTitle>
            <CardDescription>Active tokens in queue</CardDescription>
          </CardHeader>
          <CardContent>
            {queueTokens.length === 0 ? (
              <p className="text-center text-gray-500 py-8">No tokens in queue</p>
            ) : (
              <div className="space-y-3">
                {queueTokens.map((token, index) => (
                  <div 
                    key={token.id}
                    className={`flex items-center justify-between p-4 rounded-lg border ${
                      token.status === 'called' ? 'bg-blue-50 border-blue-200' : 'bg-white'
                    }`}
                    data-testid={`queue-token-${token.id}`}
                  >
                    <div className="flex items-center space-x-4">
                      <div className="text-2xl font-bold text-gray-700">
                        #{token.token_number}
                      </div>
                      <div>
                        <p className="font-medium">{token.student_name}</p>
                        <p className="text-sm text-gray-600">Position: {index + 1}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-4">
                      {getStatusBadge(token.status)}
                      {token.status === 'waiting' && (
                        <Button 
                          size="sm"
                          onClick={() => axios.post(`${API}/tokens/${token.id}/call`).then(() => {
                            toast.success('Token called!');
                            fetchQueueTokens(selectedShop.id);
                          })}
                          data-testid={`call-token-${token.id}`}
                        >
                          Call
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default ShopDashboard;
