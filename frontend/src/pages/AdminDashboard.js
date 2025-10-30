import { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LogOut, Store, Users, Ticket, Activity, Plus } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const AdminDashboard = ({ user, setUser }) => {
  const [stats, setStats] = useState({});
  const [shops, setShops] = useState([]);
  const [users, setUsers] = useState([]);
  const [showAddShop, setShowAddShop] = useState(false);
  const [newShop, setNewShop] = useState({
    name: '',
    description: '',
    location: ''
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchStats();
    fetchShops();
    fetchUsers();
  }, []);

  const fetchStats = async () => {
    try {
      const response = await axios.get(`${API}/admin/stats`);
      setStats(response.data);
    } catch (error) {
      toast.error('Failed to load stats');
    }
  };

  const fetchShops = async () => {
    try {
      const response = await axios.get(`${API}/shops`);
      setShops(response.data);
    } catch (error) {
      toast.error('Failed to load shops');
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await axios.get(`${API}/admin/users`);
      setUsers(response.data);
    } catch (error) {
      toast.error('Failed to load users');
    }
  };

  const handleCreateShop = async (e) => {
    e.preventDefault();
    setLoading(true);
    
    try {
      await axios.post(`${API}/shops`, newShop);
      toast.success('Shop created successfully!');
      setNewShop({ name: '', description: '', location: '' });
      setShowAddShop(false);
      fetchShops();
      fetchStats();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create shop');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-pink-50 to-rose-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-lg border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900" style={{ fontFamily: 'Space Grotesk' }}>
              Admin Dashboard
            </h1>
            <p className="text-sm text-gray-600">System Overview - {user.name}</p>
          </div>
          <Button variant="outline" onClick={handleLogout} data-testid="logout-button">
            <LogOut className="w-4 h-4 mr-2" />
            Logout
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Overview */}
        <div className="grid md:grid-cols-4 gap-6 mb-8">
          <Card data-testid="total-users-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Users className="w-5 h-5 text-blue-600" />
                <span>Total Users</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">{stats.total_users || 0}</p>
            </CardContent>
          </Card>

          <Card data-testid="total-shops-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Store className="w-5 h-5 text-green-600" />
                <span>Total Shops</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">{stats.total_shops || 0}</p>
            </CardContent>
          </Card>

          <Card data-testid="total-tokens-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Ticket className="w-5 h-5 text-purple-600" />
                <span>Total Tokens</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">{stats.total_tokens_generated || 0}</p>
            </CardContent>
          </Card>

          <Card data-testid="active-tokens-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Activity className="w-5 h-5 text-orange-600" />
                <span>Active Tokens</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold">{stats.active_tokens || 0}</p>
            </CardContent>
          </Card>
        </div>

        {/* Shops Management */}
        <Card className="mb-8">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Shops Management</CardTitle>
                <CardDescription>Manage all canteen shops</CardDescription>
              </div>
              <Button 
                onClick={() => setShowAddShop(true)}
                className="bg-gradient-to-r from-purple-600 to-pink-600"
                data-testid="add-shop-button"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Shop
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {shops.length === 0 ? (
              <p className="text-center text-gray-500 py-8">No shops available</p>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {shops.map(shop => (
                  <div 
                    key={shop.id}
                    className="p-4 border rounded-lg bg-white"
                    data-testid={`shop-${shop.id}`}
                  >
                    <h3 className="font-semibold text-lg mb-1">{shop.name}</h3>
                    <p className="text-sm text-gray-600 mb-2">{shop.description}</p>
                    <p className="text-xs text-gray-500">Location: {shop.location}</p>
                    <p className="text-xs text-gray-500">Status: {shop.status}</p>
                    <p className="text-xs text-gray-500">Current Token: #{shop.current_token}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Users List */}
        <Card>
          <CardHeader>
            <CardTitle>Users</CardTitle>
            <CardDescription>All registered users</CardDescription>
          </CardHeader>
          <CardContent>
            {users.length === 0 ? (
              <p className="text-center text-gray-500 py-8">No users found</p>
            ) : (
              <div className="space-y-2">
                {users.map(u => (
                  <div 
                    key={u.id}
                    className="flex items-center justify-between p-3 border rounded-lg bg-white"
                    data-testid={`user-${u.id}`}
                  >
                    <div>
                      <p className="font-medium">{u.name}</p>
                      <p className="text-sm text-gray-600">{u.email}</p>
                    </div>
                    <span className="px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                      {u.role}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Add Shop Dialog */}
      <Dialog open={showAddShop} onOpenChange={setShowAddShop}>
        <DialogContent data-testid="add-shop-dialog">
          <DialogHeader>
            <DialogTitle>Add New Shop</DialogTitle>
            <DialogDescription>Create a new canteen shop</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateShop} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="shop-name">Shop Name</Label>
              <Input
                id="shop-name"
                data-testid="shop-name-input"
                placeholder="Main Canteen"
                value={newShop.name}
                onChange={(e) => setNewShop({ ...newShop, name: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="shop-description">Description</Label>
              <Input
                id="shop-description"
                data-testid="shop-description-input"
                placeholder="Quick snacks and beverages"
                value={newShop.description}
                onChange={(e) => setNewShop({ ...newShop, description: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="shop-location">Location</Label>
              <Input
                id="shop-location"
                data-testid="shop-location-input"
                placeholder="Ground Floor, Block A"
                value={newShop.location}
                onChange={(e) => setNewShop({ ...newShop, location: e.target.value })}
                required
              />
            </div>
            <Button 
              type="submit" 
              className="w-full bg-gradient-to-r from-purple-600 to-pink-600"
              disabled={loading}
              data-testid="create-shop-button"
            >
              {loading ? 'Creating...' : 'Create Shop'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminDashboard;
