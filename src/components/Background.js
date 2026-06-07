import React from 'react';
import { createUseStyles } from 'react-jss';

const useStyles = createUseStyles({

  wrapper: {
    position: 'fixed',
    inset: 0,
    zIndex: 0,
    overflow: 'hidden',
    pointerEvents: 'none',
  },

  leftSide: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '50%',
    height: '100%',
    backgroundImage: "url('/images/landing/map.jpg')",
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  },

  rightSide: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: '50%',
    height: '100%',
    backgroundImage: "url('/images/landing/plant.jpg')",
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  },

  overlay: {
    position: 'absolute',
    inset: 0,
    background:
      'linear-gradient(rgba(255,255,255,0.55), rgba(255,255,255,0.55))',
  },

  centerGlow: {
    position: 'absolute',
    left: '50%',
    top: 0,
    transform: 'translateX(-50%)',
    width: '400px',
    height: '100%',
    background:
      'linear-gradient(to right, transparent, rgba(255,255,255,0.85), transparent)',
  },
});

const Background = () => {
  const classes = useStyles();

  return (
    <div className={classes.wrapper}>
      <div className={classes.leftSide} />
      <div className={classes.rightSide} />
      <div className={classes.overlay} />
      <div className={classes.centerGlow} />
    </div>
  );
};

export default Background;