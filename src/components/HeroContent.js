import React from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';
import { fadeInUp } from '../animations';

const useStyles = createUseStyles({
  '@keyframes fadeInUp': fadeInUp,

  container: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    padding: '0 2rem',
    maxWidth: '1000px',
    width: '100%',
  },

  eyebrow: {
    fontFamily: theme.fonts.subtitle,
    fontSize: '1rem',
    color: '#0095B6',
    marginBottom: '1rem',
    animation: 'fadeInUp 0.8s ease both',
  },

  heading: {
    fontFamily: theme.fonts.display,
    fontSize: 'clamp(4rem, 9vw, 8rem)',
    color: '#000',
    lineHeight: 1,
    marginBottom: '1rem',
    textTransform: 'uppercase',
    letterSpacing: '2px',
    animation: 'fadeInUp 1s ease both 0.2s',

    [theme.breakpoints.mobile]: {
      fontSize: 'clamp(2.8rem, 12vw, 4rem)',
    },
  },

  blueText: {
    color: '#0095B6',
  },

  divider: {
    width: '120px',
    height: '4px',
    background: '#0095B6',
    borderRadius: '50px',
    margin: '1rem auto 2rem auto',
    animation: 'fadeInUp 1s ease both 0.4s',
  },

  subtitle: {
    fontFamily: theme.fonts.subtitle,
    fontSize: '1.4rem',
    color: '#111',
    marginBottom: '1rem',
    animation: 'fadeInUp 1s ease both 0.6s',

    [theme.breakpoints.mobile]: {
      fontSize: '1.1rem',
    },
  },

  description: {
    fontFamily: theme.fonts.body,
    fontSize: '1.05rem',
    lineHeight: 1.8,
    color: '#333',
    maxWidth: '700px',
    animation: 'fadeInUp 1s ease both 0.8s',

    [theme.breakpoints.mobile]: {
      fontSize: '0.95rem',
    },
  },
});

const HeroContent = () => {
  const classes = useStyles();

  return (
    <div className={classes.container}>
      <p className={classes.eyebrow}>
        AI Powered Tourism Platform
      </p>

      <h1 className={classes.heading}>
        Welcome To <br />
        <span className={classes.blueText}>
          Steel City
        </span>
      </h1>

      <div className={classes.divider} />

      <p className={classes.subtitle}>
        Discover • Explore • Experience
      </p>

      <p className={classes.description}>
        Explore the culture, heritage, attractions, food,
        wildlife, and hidden gems of Jamshedpur through an
        intelligent AI-powered tourism platform featuring
        smart search, recommendations, chatbot assistance,
        and personalized travel experiences.
      </p>
    </div>
  );
};

export default HeroContent;