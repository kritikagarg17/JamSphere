/**
 * Example questions for the Ask page, one per notes topic (services/core-api/data/local_notes.csv).
 * core-api's tests (tests/test_chat.py) check that every one of these gets an answer from the notes.
 */
export const ASK_EXAMPLES: { topic: string; question: string }[] = [
  { topic: 'getting_there', question: 'How do I get to Jamshedpur from Kolkata?' },
  { topic: 'when_to_visit', question: 'When is the best time to visit Jamshedpur?' },
  { topic: 'main_sites', question: 'What are the zoo timings?' },
  { topic: 'events', question: "When is Founder's Day celebrated?" },
  { topic: 'safety', question: 'What is the emergency number in India?' },
  { topic: 'getting_there', question: 'Jamshedpur ka railway station kaunsa hai?' },
]

export const ASK_MAX_CHARS = 200
