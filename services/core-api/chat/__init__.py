"""Chat module: "Ask about Jamshedpur", answered only from data/local_notes.csv.

Public interface: chat_bp, init_chat, answer, load_notes, Note, NotesError, Retriever, QuestionTerms,
load_terms, TermsError, NoteRewriter, AiServiceRewriteTransport, make_rewriter, config.
"""
from . import config
from .notes import Note, NotesError, load_notes
from .retrieve import Retriever
from .rewrite import AiServiceRewriteTransport, NoteRewriter, make_rewriter
from .routes import chat_bp, init_chat
from .service import QuestionError, answer
from .terms import QuestionTerms, TermsError, load_terms

__all__ = ["chat_bp", "init_chat", "answer", "QuestionError", "load_notes", "Note", "NotesError", "Retriever",
           "QuestionTerms", "load_terms", "TermsError", "NoteRewriter", "AiServiceRewriteTransport", "make_rewriter",
           "config"]
