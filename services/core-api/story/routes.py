"""Read-only story routes. Data comes from app.config['STORY_CHAPTERS']."""
from flask import Blueprint, current_app, jsonify

story_bp = Blueprint("story", __name__)


def _chapters():
    return current_app.config["STORY_CHAPTERS"]


@story_bp.get("/api/story")
def list_chapters():
    chapters = _chapters().list()
    return jsonify(count=len(chapters), chapters=chapters)


@story_bp.get("/api/story/<chapter_id>")
def get_chapter(chapter_id):
    chapter = _chapters().get(chapter_id)
    if chapter is None:
        return jsonify(error={"code": "chapter_not_found", "message": f"No chapter with id '{chapter_id}'"}), 404
    return jsonify(chapter)
