import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  define: {
    // This makes the Vercel environment variable VITE_API_KEY available 
    // in your app as process.env.API_KEY
    'process.env.API_KEY': JSON.stringify(process.env.VITE_API_KEY)
  }
});
