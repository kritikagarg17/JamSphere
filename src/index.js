import React from 'react';
import ReactDOM from 'react-dom/client';
import { JssProvider, createGenerateId } from 'react-jss';
import { create } from 'jss';
import preset from 'jss-preset-default';
import App from './App';

// FORCE GLOBAL SCROLL
document.documentElement.style.height = 'auto';
document.documentElement.style.overflowY = 'auto';

document.body.style.height = 'auto';
document.body.style.margin = '0';
document.body.style.overflowY = 'auto';

const jss = create(preset());
const generateId = createGenerateId();

const root = ReactDOM.createRoot(document.getElementById('root'));

root.render(
  <React.StrictMode>
    <JssProvider jss={jss} generateId={generateId}>
      <App />
    </JssProvider>
  </React.StrictMode>
);