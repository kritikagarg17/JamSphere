import React, { useState, useCallback } from 'react';
import { createUseStyles } from 'react-jss';
import { fadeInUp, pulseGlow } from '../animations';

const useStyles = createUseStyles({
  '@keyframes fadeInUp': fadeInUp,
  '@keyframes pulseGlow': pulseGlow,

  wrapper: {
    marginTop: '2.8rem',
    animation: 'fadeInUp 0.9s ease both 1.2s',
  },

  button: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '10px',
    padding: '16px 42px',
    borderRadius: '50px',
    border: '2px solid #0095B6',
    background: '#0095B6',
    color: '#ffffff',
    cursor: 'pointer',
    fontFamily:
      "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
    fontSize: '1rem',
    letterSpacing: '2px',
    textTransform: 'uppercase',
    transition: 'all 0.3s ease',
    animation: 'pulseGlow 2.6s ease-in-out infinite',

    '&:hover': {
      background: '#007E99',
      transform: 'translateY(-4px)',
      boxShadow: '0 10px 25px rgba(0,149,182,0.25)',
    },

    '&:focus': {
      outline: 'none',
    },
  },

  buttonHovered: {
    background: '#007E99',
  },

  arrow: {
    transition: 'all 0.3s ease',
    fontSize: '1.1rem',
  },

  arrowHovered: {
    transform: 'translateX(6px)',
  },
});

const ExploreButton = ({ onClick }) => {
  const classes = useStyles();
  const [hovered, setHovered] = useState(false);

  const handleEnter = useCallback(() => {
    setHovered(true);
  }, []);

  const handleLeave = useCallback(() => {
    setHovered(false);
  }, []);

  const btnClass = [
    classes.button,
    hovered ? classes.buttonHovered : '',
  ].join(' ');

  const arrowClass = [
    classes.arrow,
    hovered ? classes.arrowHovered : '',
  ].join(' ');

  return (
    <div className={classes.wrapper}>
      <button
        className={btnClass}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onClick={() => {
          onClick && onClick();
        }}
      >
        Explore Now
        <span
          className={arrowClass}
          aria-hidden="true"
        >
          →
        </span>
      </button>
    </div>
  );
};

export default ExploreButton;