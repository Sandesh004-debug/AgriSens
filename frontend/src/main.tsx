import { createRoot } from 'react-dom/client';
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from './App.tsx';
import './index.css';

const rawClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const GOOGLE_CLIENT_ID =
  rawClientId && !rawClientId.startsWith('YOUR_GOOGLE_CLIENT_ID') ? rawClientId.trim() : '';

const rootElement = document.getElementById('root')!;

createRoot(rootElement).render(
  GOOGLE_CLIENT_ID ? (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <App />
    </GoogleOAuthProvider>
  ) : (
    <App />
  ),
);
