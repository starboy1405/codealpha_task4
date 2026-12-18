import { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { useTheme } from './ThemeContext';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { setTheme } = useTheme();

  useEffect(() => {
    const token = localStorage.getItem('circlenet_token');
    if (!token) {
      setLoading(false);
      return;
    }

    apiRequest('/auth/me')
      .then((data) => {
        setUser(data.user);
        if (data.user?.theme_preference) {
          setTheme(data.user.theme_preference);
        }
        connectSocket(token);
      })
      .catch(() => {
        localStorage.removeItem('circlenet_token');
      })
      .finally(() => setLoading(false));
  }, [setTheme]);

  const login = async (identifier, password) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password })
    });
    localStorage.setItem('circlenet_token', data.token);
    setUser(data.user);
    if (data.user?.theme_preference) {
      setTheme(data.user.theme_preference);
    }
    connectSocket(data.token);
    return data.user;
  };

  const register = async (payload) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    localStorage.setItem('circlenet_token', data.token);
    setUser(data.user);
    connectSocket(data.token);
    return data.user;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    }
    localStorage.removeItem('circlenet_token');
    disconnectSocket();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
