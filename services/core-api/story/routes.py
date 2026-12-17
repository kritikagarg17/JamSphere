"""Read-only story routes. Data comes from app.config['STORY_CHAPTERS'] and app.config['STORY_MEDIA']."""
from flask import Blueprint, current_app, jsonify

story_bp = Blueprint("story", __name__)
MAX_ID_LEN = 100


def _with_photos(chapter):
    return {**chapter, "photos": current_app.config["STORY_MEDIA"].for_chapter(chapter["chapter_id"])}


@story_bp.get("/api/story")
def list_chapters():
    chapters = [_with_photos(c) for c in current_app.config["STORY_CHAPTERS"].list()]
    return jsonify(count=len(chapters), chapters=chapters)


@story_bp.get("/api/story/<chapter_id>")
def get_chapter(chapter_id):
    if len(chapter_id) > MAX_ID_LEN:
        return jsonify(error={"code": "chapter_not_found", "message": "No chapter with that id"}), 404
    chapter = current_app.config["STORY_CHAPTERS"].get(chapter_id)
    if chapter is None:
        return jsonify(error={"code": "chapter_not_found", "message": f"No chapter with id '{chapter_id}'"}), 404
    return jsonify(_with_photos(chapter))
