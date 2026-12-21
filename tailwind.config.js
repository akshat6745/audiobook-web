/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      screens: {
        // Laptop-height windows: keep the first screen (e.g. Continue listening) above the fold.
        short: { raw: '(max-height: 920px)' },
      },
      colors: {
        // "Lamplight" — shared with the mobile app (lib/theme/app_theme.dart).
        lamp: {
          bg: '#121013',
          surface: '#1B191D',
          card: '#252228',
          outline: '#332F36',
          text: '#F2EDE4',
          muted: '#A29C94',
          primary: '#E8B66B',
          onPrimary: '#2B1D08',
          accent: '#E09A6E',
          success: '#86B98B',
          error: '#E2736B',
        },
        primary: {
          50: '#fdf8ef',
          100: '#faeed8',
          200: '#f4dcb0',
          300: '#efc98a',
          400: '#ebbf79',
          500: '#E8B66B',
          600: '#cf9a4f',
          700: '#a97a3a',
          800: '#7d5a2b',
          900: '#553d1d',
          950: '#2B1D08',
        },
        slate: {
          50: '#faf7f2',
          100: '#F2EDE4',
          200: '#e0dad0',
          300: '#c9c2b8',
          400: '#A29C94',
          500: '#6f6972',
          600: '#4a4550',
          700: '#332F36',
          800: '#252228',
          900: '#1B191D',
          950: '#121013',
        },
        dark: {
          50: '#faf7f2',
          100: '#F2EDE4',
          200: '#e0dad0',
          300: '#c9c2b8',
          400: '#A29C94',
          500: '#6f6972',
          600: '#4a4550',
          700: '#332F36',
          800: '#252228',
          900: '#1B191D',
          950: '#121013',
        },
        accent: {
          50: '#fdf3ee',
          100: '#fae4d8',
          200: '#f4c9b2',
          300: '#eeb291',
          400: '#e7a67f',
          500: '#E09A6E',
          600: '#c77d52',
          700: '#a1613e',
          800: '#77472e',
          900: '#4f2f1f',
          950: '#2a1810',
        },
      },
      animation: {
        'spin': 'spin 1s linear infinite',
        'ping': 'ping 1s cubic-bezier(0, 0, 0.2, 1) infinite',
        'pulse': 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'bounce': 'bounce 1s infinite',
        'fade-in': 'fadeIn 0.5s ease-out',
        'fade-in-up': 'fadeInUp 0.5s ease-out',
        'fade-in-down': 'fadeInDown 0.5s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'slide-in-left': 'slideInLeft 0.3s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'float': 'float 3s ease-in-out infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'shimmer': 'shimmer 2s linear infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeInDown: {
          '0%': { opacity: '0', transform: 'translateY(-20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(20px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        slideInLeft: {
          '0%': { opacity: '0', transform: 'translateX(-20px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.9)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        glow: {
          '0%': { boxShadow: '0 0 5px rgba(232, 182, 107, 0.5)' },
          '100%': { boxShadow: '0 0 20px rgba(232, 182, 107, 0.8)' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      boxShadow: {
        'glow': '0 0 20px rgba(232, 182, 107, 0.5)',
        'glow-lg': '0 0 40px rgba(232, 182, 107, 0.6)',
        'inner-glow': 'inset 0 0 20px rgba(232, 182, 107, 0.3)',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic': 'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
        'mesh-gradient': 'linear-gradient(45deg, #667eea 0%, #764ba2 100%)',
      },
      fontFamily: {
        'display': ['Inter', 'system-ui', 'sans-serif'],
        'serif': ['Literata', 'Georgia', 'Noto Serif', 'serif'],
      },
    },
  },
  plugins: [],
}