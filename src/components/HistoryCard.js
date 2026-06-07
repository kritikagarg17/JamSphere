import React, { useState } from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';
import { fadeInUp } from '../animations';

const useStyles = createUseStyles({
  '@keyframes fadeInUp': fadeInUp,

  card: {
    position: 'relative',
    aspectRatio: '1 / 1',
    borderRadius: '20px',
    overflow: 'hidden',
    cursor: 'pointer',
    background: '#ffffff',
    border: '1px solid rgba(0,149,182,0.15)',
    boxShadow: '0 8px 25px rgba(0,0,0,0.06)',
    transition:
      'transform 0.3s ease, box-shadow 0.3s ease, border-color 0.3s ease',
    animation: ({ delay }) =>
      `fadeInUp 0.8s ease both ${delay}s`,

    '&:hover': {
      transform: 'translateY(-8px)',
      borderColor: '#0095B6',
      boxShadow: '0 18px 40px rgba(0,149,182,0.18)',
    },
  },

  cardOverlay: {
    display: 'none',
  },

  cardOverlayHovered: {
    display: 'none',
  },

  accentLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '5px',
    background: '#0095B6',
  },

  content: {
    position: 'relative',
    zIndex: 2,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-end',
    padding: '1.6rem',
  },

  iconWrap: {
    position: 'absolute',
    top: '1.5rem',
    left: '1.5rem',
    width: '64px',
    height: '64px',
    borderRadius: '16px',
    background: 'rgba(0,149,182,0.08)',
    border: '2px solid rgba(0,149,182,0.15)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '2rem',
    transition: 'all 0.3s ease',
  },

  iconWrapHovered: {
    background: 'rgba(0,149,182,0.15)',
    transform: 'scale(1.08)',
  },

  title: {
    fontFamily: theme.fonts.display,
    fontSize: '1.4rem',
    color: '#000',
    marginBottom: '12px',
    lineHeight: 1.2,
  },

  teaser: {
    fontFamily: theme.fonts.body,
    fontSize: '0.95rem',
    color: '#444',
    lineHeight: 1.7,
  },

  readMore: {
    marginTop: '18px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    fontFamily: theme.fonts.subtitle,
    fontSize: '0.95rem',
    color: '#0095B6',
    transition: 'all 0.3s ease',
  },

  readMoreHovered: {
    gap: '12px',
  },
});

const HistoryCard = ({
  icon,
  title,
  teaser,
  delay = 0.4,
  onClick,
}) => {
  const classes = useStyles({ delay });
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className={classes.card}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={title}
    >
      <div className={classes.accentLine} />

      <div
        className={`${classes.iconWrap} ${
          hovered ? classes.iconWrapHovered : ''
        }`}
      >
        {icon}
      </div>

      <div className={classes.content}>
        <h3 className={classes.title}>
          {title}
        </h3>

        <p className={classes.teaser}>
          {teaser}
        </p>

        <span
          className={`${classes.readMore} ${
            hovered ? classes.readMoreHovered : ''
          }`}
        >
          Discover →
        </span>
      </div>
    </div>
  );
};

export default HistoryCard;