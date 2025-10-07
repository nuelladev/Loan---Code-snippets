const express = require('express');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

class AuthService {
  async login(username, password) {
    const user = await this.validateCredentials(username, password);
    
    const accessToken = jwt.sign(
      { userId: user.id, role: user.role, permissions: user.permissions },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );
    
    const refreshToken = jwt.sign(
      { userId: user.id, type: 'refresh' },
      process.env.REFRESH_SECRET,
      { expiresIn: '5m' }
    );
    
    return { accessToken, refreshToken, expiresIn: '5m' };
  }
  
  authenticateToken(req, res, next) {
    const token = req.headers['authorization']?.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }
    
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
      if (err) return res.status(403).json({ error: 'Invalid token' });
      req.user = user;
      next();
    });
  }

  async validateCredentials(username, password) {
    return { id: 1, role: 'user', permissions: ['read', 'write'] };
  }
}

const authService = new AuthService();

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const result = await authService.login(username, password);
    res.json(result);
  } catch (error) {
    res.status(401).json({ error: 'Login failed' });
  }
});

app.listen(PORT, () => {
  console.log(`Auth service running on port ${PORT}`);
});