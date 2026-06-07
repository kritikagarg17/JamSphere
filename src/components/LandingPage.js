import React, { useCallback } from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';
import Navbar       from './Navbar';
import Background   from './Background';
import HeroContent  from './HeroContent';
import ExploreButton from './ExploreButton';

// ── JSS Stylesheet ────────────────────────────────────────────────────────────
const useStyles = createUseStyles({
  // Full-viewport root: clips overflow, provides the positioning context
  root: {
    position:   'relative',
    width:       '100%',
    height:      '100vh',
    minHeight:   '100svh',   // safe-area-aware on mobile
    overflow:    'hidden',
    background:  theme.colors.bgDeep,
    cursor:      'default',
  },

  // All foreground content lives here, centered
  stage: {
    position:       'relative',
    zIndex:         10,
    height:         '100%',
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    justifyContent: 'center',
  },
});

// ── Component ─────────────────────────────────────────────────────────────────
const LandingPage = ({ onExplore }) => {
  const classes = useStyles();

  // Navigate to the main dashboard — update path as needed
    const handleExplore = useCallback(() => {
  if (onExplore) onExplore();
}, [onExplore]);

  return (
    <div className={classes.root}>
      {/* Layered background (photo + overlays) */}
      <Background />

      {/* Transparent navbar */}
      <Navbar />

      {/* Centered hero content */}
      <main className={classes.stage}>
        <HeroContent />
        <ExploreButton onClick={handleExplore} />
      </main>
    </div>
  );
};

export default LandingPage;
