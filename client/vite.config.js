import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/
            },
            {
              name: 'supabase-vendor',
              test: /node_modules[\\/]@supabase[\\/]/
            },
            {
              name: 'ui-vendor',
              test: /node_modules[\\/](framer-motion|lucide-react|react-hot-toast)[\\/]/
            }
          ]
        }
      }
    }
  }
})
