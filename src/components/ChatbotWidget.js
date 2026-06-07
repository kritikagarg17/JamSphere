import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createUseStyles } from 'react-jss';
import theme from '../theme';

const useStyles = createUseStyles({
  '@keyframes popIn': {
    from: { opacity: 0, transform: 'scale(0.6) translateY(20px)' },
    to:   { opacity: 1, transform: 'scale(1) translateY(0)' },
  },
  '@keyframes slideUp': {
    from: { opacity: 0, transform: 'translateY(24px) scale(0.97)' },
    to:   { opacity: 1, transform: 'translateY(0) scale(1)' },
  },
  '@keyframes typingDot': {
    '0%, 80%, 100%': { transform: 'scale(0.6)', opacity: 0.4 },
    '40%':           { transform: 'scale(1)',   opacity: 1   },
  },

  // Floating trigger button
  fab: {
    position: 'fixed',
    bottom: '2rem',
    right: '2rem',
    zIndex: 200,
    width: '60px',
    height: '60px',
    borderRadius: '50%',
    border: '1px solid rgba(212,175,95,0.5)',
    background: 'rgba(20,16,8,0.85)',
    backdropFilter: 'blur(18px)',
    WebkitBackdropFilter: 'blur(18px)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1.55rem',
    boxShadow: '0 8px 32px rgba(0,0,0,0.45), 0 0 0 0 rgba(212,175,95,0.3)',
    transition: 'transform 0.28s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.25s ease',
    animation: 'popIn 0.5s cubic-bezier(0.34,1.56,0.64,1) both 1.5s',
    outline: 'none',
    '&:hover': {
      transform: 'scale(1.12)',
      boxShadow: '0 12px 40px rgba(0,0,0,0.55), 0 0 0 8px rgba(212,175,95,0.12)',
    },
    '&:active': {
      transform: 'scale(0.95)',
    },

    [theme.breakpoints.mobile]: {
      bottom: '1.2rem',
      right: '1.2rem',
      width: '54px',
      height: '54px',
    },
  },

  // Badge dot when closed
  badge: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    background: 'rgba(212,175,95,0.9)',
    border: '2px solid rgba(20,16,8,0.9)',
  },

  // Chat panel
  panel: {
    position: 'fixed',
    bottom: '5.5rem',
    right: '2rem',
    zIndex: 200,
    width: 'clamp(300px, 90vw, 380px)',
    borderRadius: '20px',
    overflow: 'hidden',
    border: '1px solid rgba(255,255,255,0.12)',
    background: 'rgba(10,12,20,0.92)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    boxShadow: '0 24px 64px rgba(0,0,0,0.7), 0 0 0 1px rgba(212,175,95,0.12)',
    animation: 'slideUp 0.35s cubic-bezier(0.34,1.56,0.64,1) both',
    display: 'flex',
    flexDirection: 'column',
    height: '460px',

    [theme.breakpoints.mobile]: {
      right: '1rem',
      left: '1rem',
      width: 'auto',
      bottom: '5rem',
    },
  },

  panelHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    padding: '1rem 1.2rem',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
    background: 'rgba(212,175,95,0.07)',
    flexShrink: 0,
  },

  avatarWrap: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: 'rgba(212,175,95,0.18)',
    border: '1px solid rgba(212,175,95,0.4)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1.1rem',
    flexShrink: 0,
  },

  headerText: {
    flex: 1,
  },

  headerTitle: {
    fontFamily: theme.fonts.display,
    fontSize: '0.95rem',
    fontWeight: 500,
    color: '#ffffff',
    lineHeight: 1.2,
  },

  headerSub: {
    fontFamily: theme.fonts.body,
    fontSize: '0.68rem',
    fontWeight: 300,
    color: 'rgba(255,255,255,0.45)',
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
  },

  onlineDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: '#4ade80',
    display: 'inline-block',
  },

  closeBtn: {
    background: 'transparent',
    border: 'none',
    color: 'rgba(255,255,255,0.4)',
    cursor: 'pointer',
    fontSize: '1.1rem',
    padding: '0.2rem',
    lineHeight: 1,
    borderRadius: '6px',
    transition: 'color 0.2s ease',
    '&:hover': { color: '#ffffff' },
  },

  // Messages scroll area
  messages: {
    flex: 1,
    overflowY: 'auto',
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
    scrollbarWidth: 'thin',
    scrollbarColor: 'rgba(255,255,255,0.1) transparent',
  },

  msgBubble: {
    maxWidth: '82%',
    padding: '0.65rem 0.95rem',
    borderRadius: '14px',
    fontFamily: theme.fonts.body,
    fontSize: '0.82rem',
    fontWeight: 300,
    lineHeight: 1.65,
  },

  msgBot: {
    alignSelf: 'flex-start',
    background: 'rgba(255,255,255,0.07)',
    border: '1px solid rgba(255,255,255,0.08)',
    color: 'rgba(255,255,255,0.88)',
    borderBottomLeftRadius: '4px',
  },

  msgUser: {
    alignSelf: 'flex-end',
    background: 'rgba(212,175,95,0.18)',
    border: '1px solid rgba(212,175,95,0.25)',
    color: 'rgba(255,255,255,0.92)',
    borderBottomRightRadius: '4px',
  },

  // Typing indicator
  typing: {
    alignSelf: 'flex-start',
    background: 'rgba(255,255,255,0.07)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '14px',
    borderBottomLeftRadius: '4px',
    padding: '0.75rem 1rem',
    display: 'flex',
    gap: '4px',
    alignItems: 'center',
  },

  dot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: 'rgba(212,175,95,0.8)',
    animationName: 'typingDot',
    animationDuration: '1.2s',
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
  },

  // Input row
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    padding: '0.85rem 1rem',
    borderTop: '1px solid rgba(255,255,255,0.08)',
    flexShrink: 0,
  },

  chatInput: {
    flex: 1,
    background: 'rgba(255,255,255,0.06)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '10px',
    padding: '0.6rem 0.9rem',
    color: '#ffffff',
    fontFamily: theme.fonts.body,
    fontSize: '0.82rem',
    fontWeight: 300,
    outline: 'none',
    transition: 'border-color 0.2s ease',
    '&::placeholder': { color: 'rgba(255,255,255,0.3)' },
    '&:focus': { borderColor: 'rgba(212,175,95,0.5)' },
  },

  sendBtn: {
    width: '36px',
    height: '36px',
    borderRadius: '10px',
    border: 'none',
    background: 'rgba(212,175,95,0.85)',
    color: '#1a1206',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.95rem',
    flexShrink: 0,
    transition: 'transform 0.2s ease, background 0.2s ease',
    '&:hover': { background: 'rgba(212,175,95,1)', transform: 'scale(1.08)' },
    '&:active': { transform: 'scale(0.93)' },
  },
});

// Simple bot response map
const BOT_REPLIES = [
  "Jamshedpur, also known as Steel City, is home to the magnificent Tata Steel plant — the first steel plant in Asia! 🏭",
  "Jubilee Park is a stunning garden spread over 225 acres, perfect for an evening stroll. Built by TISCO in 1958! 🌳",
  "Dimna Lake offers breathtaking sunrise views and is surrounded by the Dalma Hills. A must-visit! 🌅",
  "The cuisine here is amazing! Try litti-chokha, thekua, and the famous Jamshedpur mutton curry. 🍽️",
  "Founded in 1907 by Jamsetji Nusserwanji Tata, Jamshedpur is one of India's most planned industrial cities. 🏙️",
  "Dalma Wildlife Sanctuary is just 10 km away and is home to wild elephants, leopards, and deer! 🐘",
];

let replyIndex = 0;

const ChatbotWidget = () => {
  const classes = useStyles();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: 'bot', text: 'Namaste! 🙏 I\'m your Jamsphere guide. Ask me anything about Jamshedpur — history, food, places, or hidden gems!' },
  ]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typing]);

  const sendMessage = useCallback(() => {
    const text = input.trim();
    if (!text) return;
    setMessages(prev => [...prev, { role: 'user', text }]);
    setInput('');
    setTyping(true);

    setTimeout(() => {
      setTyping(false);
      const reply = BOT_REPLIES[replyIndex % BOT_REPLIES.length];
      replyIndex++;
      setMessages(prev => [...prev, { role: 'bot', text: reply }]);
    }, 1400);
  }, [input]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter') sendMessage();
  }, [sendMessage]);

  return (
    <>
      {/* Chat panel */}
      {open && (
        <div className={classes.panel} role="dialog" aria-label="Jamsphere Chatbot">
          <div className={classes.panelHeader}>
            <div className={classes.avatarWrap}>🤖</div>
            <div className={classes.headerText}>
              <div className={classes.headerTitle}>Jamsphere AI</div>
              <div className={classes.headerSub}>
                <span className={classes.onlineDot} />
                Online · City Guide Assistant
              </div>
            </div>
            <button className={classes.closeBtn} onClick={() => setOpen(false)} aria-label="Close chat">✕</button>
          </div>

          <div className={classes.messages}>
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`${classes.msgBubble} ${msg.role === 'bot' ? classes.msgBot : classes.msgUser}`}
              >
                {msg.text}
              </div>
            ))}
            {typing && (
              <div className={classes.typing}>
                <span className={classes.dot} style={{ animationDelay: '0s' }} />
                <span className={classes.dot} style={{ animationDelay: '0.2s' }} />
                <span className={classes.dot} style={{ animationDelay: '0.4s' }} />
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className={classes.inputRow}>
            <input
              className={classes.chatInput}
              type="text"
              placeholder="Ask about Jamshedpur..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Chat input"
            />
            <button className={classes.sendBtn} onClick={sendMessage} aria-label="Send message">
              ➤
            </button>
          </div>
        </div>
      )}

      {/* FAB trigger */}
      <button
        className={classes.fab}
        onClick={() => setOpen(o => !o)}
        aria-label={open ? 'Close chatbot' : 'Open chatbot'}
        aria-expanded={open}
      >
        {open ? '✕' : '🤖'}
        {!open && <span className={classes.badge} aria-hidden="true" />}
      </button>
    </>
  );
};

export default ChatbotWidget;
