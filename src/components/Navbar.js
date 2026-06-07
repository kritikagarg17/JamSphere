import React from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';
import { fadeInDown } from '../animations';

const useStyles = createUseStyles({
  '@keyframes fadeInDown': fadeInDown,

  nav: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '1.4rem 3rem',
    background: 'rgba(255,255,255,0.85)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    borderBottom: '1px solid rgba(0,149,182,0.15)',
    animation: 'fadeInDown 0.8s ease both',

    [theme.breakpoints.mobile]: {
      padding: '1rem 1.2rem',
    },
  },

  leftSection: {
    display: 'flex',
    alignItems: 'center',
  },

  logo: {
    fontFamily: theme.fonts.display,
    fontSize: 'clamp(1.8rem, 3vw, 2.4rem)',
    color: '#000',
    lineHeight: 1,
    userSelect: 'none',
    letterSpacing: '3px',
    textTransform: 'uppercase',
  },

  logoAccent: {
    color: '#0095B6',
  },

  rule: {
    width: '70px',
    height: '3px',
    background: '#0095B6',
    borderRadius: '30px',
    marginLeft: '18px',
  },

  tagline: {
    fontFamily: theme.fonts.subtitle,
    fontSize: '0.95rem',
    color: '#444',
    letterSpacing: '2px',
    textTransform: 'uppercase',

    [theme.breakpoints.mobile]: {
      display: 'none',
    },
  },
});

const Navbar = () => {
  const classes = useStyles();

  return (
    <nav className={classes.nav} role="banner">

      <div className={classes.leftSection}>
        <span className={classes.logo}>
          Jam<span className={classes.logoAccent}>sphere</span>
        </span>

        <span
          className={classes.rule}
          aria-hidden="true"
        />
      </div>

      <span className={classes.tagline}>
        AI Powered Tourism Guide
      </span>

    </nav>
  );
};

export default Navbar;