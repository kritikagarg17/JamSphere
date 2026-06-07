import React from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';
import { fadeInUp, fadeInDown } from '../animations';
import SearchBar from './SearchBar';
import HistoryCard from './HistoryCard';
import ChatbotWidget from './ChatbotWidget';
import TripPlannerButton from "./TripPlannerButton";
const CARDS = [
  {
    icon: '🏛️',
    title: 'History of Jamshedpur',
    teaser:
      "Founded in 1907 by Jamsetji Tata, explore how a vision became Asia's first steel city.",
    delay: 0.5,
  },
  {
    icon: '🌿',
    title: 'Parks & Nature',
    teaser:
      'Jubilee Park, Dalma Hills, and serene lakesides await — nature at its finest.',
    delay: 0.6,
  },
  {
    icon: '🍽️',
    title: 'Food & Cuisine',
    teaser:
      'From litti-chokha to local delicacies, savour the authentic flavours of Steel City.',
    delay: 0.7,
  },
  {
    icon: '🏔️',
    title: 'Attractions',
    teaser:
      'Dimna Lake, Bhuvaneshwari Temple, and hidden trails worth every step.',
    delay: 0.8,
  },
  {
    icon: '🎭',
    title: 'Culture & Festivals',
    teaser:
      "Vibrant tribal traditions and grand festivals that colour the city's soul.",
    delay: 0.9,
  },
  {
    icon: '🦁',
    title: 'Wildlife',
    teaser:
      'Dalma Sanctuary — elephants, leopards, and rich biodiversity just beyond the city.',
    delay: 1.0,
  },
];

const useStyles = createUseStyles({
  '@keyframes fadeInUp': fadeInUp,
  '@keyframes fadeInDown': fadeInDown,

  page: {
    minHeight: '100vh',
    width: '100%',
    background: '#FFFFFF',
    position: 'relative',
    overflowX: 'hidden',
  },

  bgMesh: {
    position: 'fixed',
    inset: 0,
    zIndex: 0,
    background: `
      radial-gradient(circle at 10% 10%, rgba(0,149,182,0.08), transparent 30%),
      radial-gradient(circle at 90% 90%, rgba(0,149,182,0.06), transparent 30%),
      #FFFFFF
    `,
    pointerEvents: 'none',
  },

  navbar: {
    position: 'sticky',
    top: 0,
    zIndex: 50,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '1.2rem 2.5rem',
    background: 'rgba(255,255,255,0.95)',
    backdropFilter: 'blur(10px)',
    borderBottom: '1px solid rgba(0,149,182,0.15)',

    [theme.breakpoints.mobile]: {
      padding: '1rem 1rem',
    },
  },

  logo: {
    fontFamily: theme.fonts.display,
    fontSize: 'clamp(1.5rem, 3vw, 2rem)',
    color: '#000',
    textTransform: 'uppercase',
    letterSpacing: '2px',
  },

  logoAccent: {
    color: '#0095B6',
  },

  navRight: {
    fontFamily: theme.fonts.subtitle,
    color: '#0095B6',
    fontSize: '0.9rem',

    [theme.breakpoints.mobile]: {
      display: 'none',
    },
  },

  main: {
    position: 'relative',
    zIndex: 1,
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '4rem 2rem 6rem',

    [theme.breakpoints.mobile]: {
      padding: '2rem 1rem 4rem',
    },
  },

  searchSection: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    marginBottom: '4rem',
    animation: 'fadeInUp 0.8s ease both',
  },

  sectionHeading: {
    fontFamily: theme.fonts.display,
    fontSize: 'clamp(2rem, 4vw, 3.5rem)',
    color: '#000',
    textAlign: 'center',
    marginBottom: '10px',
  },

  sectionSub: {
    fontFamily: theme.fonts.subtitle,
    color: '#0095B6',
    fontSize: '1rem',
    marginBottom: '2rem',
    textAlign: 'center',
  },

  gridLabel: {
    fontFamily: theme.fonts.display,
    color: '#0095B6',
    fontSize: '1.2rem',
    marginBottom: '25px',
    textAlign: 'center',
  },

  goldRule: {
    display: 'inline-block',
    width: '40px',
    height: '3px',
    background: '#0095B6',
    marginRight: '10px',
    verticalAlign: 'middle',
    borderRadius: '50px',
  },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))',
    gap: '25px',

    [theme.breakpoints.mobile]: {
      gridTemplateColumns: '1fr',
    },
  },
});

const HomePage = ({
  onHistoryClick,
  onPlaceClick,
  onTripPlannerClick,
}) => {
  const classes = useStyles();

  const handleSearch = (place) => {
    if (place) {
      onPlaceClick(place);
    }
  };

  return (
    <div className={classes.page}>
      <div className={classes.bgMesh} />

      <nav className={classes.navbar}>
        <span className={classes.logo}>
          Jam<span className={classes.logoAccent}>sphere</span>
        </span>

        <span className={classes.navRight}>
          AI Powered Tourism Guide
        </span>
      </nav>

      <main className={classes.main}>
        <section className={classes.searchSection}>
          <h1 className={classes.sectionHeading}>
            Where Would You Like To Go?
          </h1>

          <p className={classes.sectionSub}>
            Discover the Best of Jamshedpur
          </p>

          <SearchBar onSearch={handleSearch} />
        </section>

        <section>
          <p className={classes.gridLabel}>
            <span className={classes.goldRule} />
            Explore By Category
          </p>

          <div className={classes.grid}>
            {CARDS.map((card) => (
              <HistoryCard
                key={card.title}
                icon={card.icon}
                title={card.title}
                teaser={card.teaser}
                delay={card.delay}
                onClick={() => {
                  if (card.title === 'History of Jamshedpur') {
                    onHistoryClick();
                  } else {
                    console.log(card.title);
                  }
                }}
              />
            ))}
          </div>
        </section>
      </main>
<TripPlannerButton
  onClick={onTripPlannerClick}
/>
      <ChatbotWidget />
    </div>
  );
};

export default HomePage;