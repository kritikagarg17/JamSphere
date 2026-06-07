import React, { useState, useCallback } from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';
import { fadeInDown } from '../animations';

const useStyles = createUseStyles({
  '@keyframes fadeInDown': fadeInDown,

  wrapper: {
    width: '100%',
    maxWidth: '750px',
    animation: 'fadeInDown 0.8s ease both 0.2s',
    padding: '0 1rem',
    position: 'relative',
  },

  label: {
    fontFamily: theme.fonts.subtitle,
    fontSize: '1rem',
    color: '#0095B6',
    display: 'block',
    marginBottom: '12px',
    textAlign: 'center',
  },

  inputRow: {
    display: 'flex',
    alignItems: 'center',
    background: '#ffffff',
    border: '2px solid #0095B6',
    borderRadius: '16px',
    padding: '0 18px',
    boxShadow: '0 8px 25px rgba(0,0,0,0.08)',

    '&:focus-within': {
      boxShadow: '0 0 0 4px rgba(0,149,182,0.15)',
    },
  },

  icon: {
    fontSize: '1.2rem',
    color: '#0095B6',
    marginRight: '12px',
  },

  input: {
    flex: 1,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    color: '#000',
    fontFamily: theme.fonts.body,
    fontSize: '1rem',
    padding: '16px 0',

    '&::placeholder': {
      color: '#666',
    },
  },

  searchBtn: {
    background: '#0095B6',
    color: '#fff',
    border: 'none',
    borderRadius: '10px',
    padding: '10px 20px',
    cursor: 'pointer',
    fontFamily: theme.fonts.display,
    fontSize: '0.9rem',
    letterSpacing: '1px',
    transition: '0.3s',

    '&:hover': {
      transform: 'translateY(-2px)',
      background: '#007e99',
    },
  },

  suggestionsBox: {
    marginTop: '12px',
    background: '#ffffff',
    borderRadius: '16px',
    overflow: 'hidden',
    border: '1px solid #d9e8ec',
    boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
  },

  suggestion: {
    padding: '15px 18px',
    cursor: 'pointer',
    borderBottom: '1px solid #eef2f4',

    '&:hover': {
      background: '#f3fbfd',
    },
  },

  suggestionName: {
    fontFamily: theme.fonts.display,
    color: '#0095B6',
    fontSize: '1rem',
    marginBottom: '4px',
  },

  suggestionCategory: {
    fontFamily: theme.fonts.body,
    color: '#444',
    fontSize: '0.9rem',
  },
});

const SearchBar = ({ onSearch }) => {
  const classes = useStyles();

  const [value, setValue] = useState('');
  const [results, setResults] = useState([]);

  const searchPlaces = async (query) => {
    if (!query.trim()) {
      setResults([]);
      return;
    }

    try {
      const response = await fetch(
        `http://127.0.0.1:5000/search?q=${query}`
      );

      const data = await response.json();
      setResults(data);
    } catch (error) {
      console.error(error);
    }
  };

  const handleSubmit = useCallback(
    (e) => {
      e.preventDefault();

      if (onSearch) {
        onSearch(value);
      }
    },
    [value, onSearch]
  );

  return (
    <div className={classes.wrapper}>
      <span className={classes.label}>
        Explore Jamshedpur
      </span>

      <form
        className={classes.inputRow}
        onSubmit={handleSubmit}
      >
        <span className={classes.icon}>⌕</span>

        <input
          className={classes.input}
          type="text"
          placeholder="Search places, attractions, lakes, parks..."
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            searchPlaces(e.target.value);
          }}
        />

        <button
          className={classes.searchBtn}
          type="submit"
        >
          Search
        </button>
      </form>

      {results.length > 0 && (
        <div className={classes.suggestionsBox}>
          {results.map((place) => (
            <div
              key={place.id}
              className={classes.suggestion}
              onClick={() => {
                setValue(place.name);
                setResults([]);

                if (onSearch) {
                  onSearch(place);
                }
              }}
            >
              <div className={classes.suggestionName}>
                {place.name}
              </div>

              <div className={classes.suggestionCategory}>
                {place.category}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SearchBar;