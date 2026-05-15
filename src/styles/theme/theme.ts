import { createTheme, type ThemeOptions } from '@mui/material/styles';

export const qvbPalette = {
  bg: '#202d3f',
  bgStart: '#273447',
  bgMid: '#202d3f',
  bgEnd: '#1b2635',
  surface: '#26364a',
  surfaceStrong: '#1f2d3f',
  surfaceSoft: '#2d4056',
  border: 'rgba(255, 255, 255, 0.14)',
  borderStrong: 'rgba(255, 255, 255, 0.2)',
  textMain: '#f8fafc',
  textSoft: '#cbd5e1',
  textMuted: '#aebdd0',
  blue: '#3b82d0',
  blueDark: '#2565a8',
  blueLight: '#7db8f1',
  blueSoft: 'rgba(59, 130, 208, 0.2)',
  red: '#d95b63',
  redDark: '#b73d48',
  redLight: '#ff9ca4',
  redSoft: 'rgba(217, 91, 99, 0.18)',
  gold: '#e3b56f',
  success: '#56c28b',
  warning: '#e3b56f',
  error: '#ff7b84',
  cardGlow: '0 24px 50px rgba(4, 10, 22, 0.24)',
};

const commonThemeOptions: ThemeOptions = {
  typography: {
    fontFamily: ['Inter'].join(','),
    h1: {
      fontSize: '2rem',
      fontWeight: 600,
    },
    h2: {
      fontSize: '1.75rem',
      fontWeight: 500,
    },
    h3: {
      fontSize: '1.5rem',
      fontWeight: 500,
    },
    h4: {
      fontSize: '1.25rem',
      fontWeight: 500,
    },
    h5: {
      fontSize: '1rem',
      fontWeight: 500,
    },
    h6: {
      fontSize: '0.875rem',
      fontWeight: 500,
    },
    body1: {
      fontSize: '1rem',
      fontWeight: 400,
      lineHeight: 1.5,
      letterSpacing: '0.5px',
    },

    body2: {
      fontSize: '0.875rem',
      fontWeight: 400,
      lineHeight: 1.4,
      letterSpacing: '0.2px',
    },
  },
  spacing: 8,
  shape: {
    borderRadius: 4,
  },
  breakpoints: {
    values: {
      xs: 0,
      sm: 600,
      md: 900,
      lg: 1200,
      xl: 1536,
    },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          colorScheme: 'dark',
        },
        body: {
          backgroundColor: qvbPalette.bg,
          color: qvbPalette.textMain,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundImage: 'none',
          backgroundColor: qvbPalette.surfaceStrong,
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          backgroundImage: 'none',
          backgroundColor: qvbPalette.surfaceStrong,
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          backgroundColor: qvbPalette.surfaceStrong,
          color: qvbPalette.textMain,
          border: `1px solid ${qvbPalette.border}`,
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        variant: 'outlined',
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          color: qvbPalette.textMain,
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          color: qvbPalette.textMuted,
          '&.Mui-focused': {
            color: qvbPalette.blueLight,
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: qvbPalette.surface,
          '& fieldset': {
            borderColor: qvbPalette.border,
          },
          '&:hover fieldset': {
            borderColor: qvbPalette.borderStrong,
          },
          '&.Mui-focused fieldset': {
            borderColor: qvbPalette.blueLight,
          },
        },
      },
    },
    MuiFilledInput: {
      styleOverrides: {
        root: {
          backgroundColor: qvbPalette.surface,
          '&:hover': {
            backgroundColor: qvbPalette.surfaceSoft,
          },
          '&.Mui-focused': {
            backgroundColor: qvbPalette.surfaceSoft,
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundColor: qvbPalette.surface,
          color: qvbPalette.textMain,
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
  },
};

const qvbThemeOptions: ThemeOptions = {
  ...commonThemeOptions,
  palette: {
    mode: 'dark',
    primary: {
      main: qvbPalette.blue,
      dark: qvbPalette.blueDark,
      light: qvbPalette.blueLight,
    },
    secondary: {
      main: qvbPalette.red,
      dark: qvbPalette.redDark,
      light: qvbPalette.redLight,
    },
    background: {
      default: qvbPalette.bg,
      paper: qvbPalette.surface,
    },
    text: {
      primary: qvbPalette.textMain,
      secondary: qvbPalette.textSoft,
      disabled: qvbPalette.textMuted,
    },
    success: {
      main: qvbPalette.success,
    },
    warning: {
      main: qvbPalette.warning,
    },
    error: {
      main: qvbPalette.error,
    },
  },
};

const lightTheme = createTheme(qvbThemeOptions);
const darkTheme = createTheme(qvbThemeOptions);

export { lightTheme, darkTheme };
