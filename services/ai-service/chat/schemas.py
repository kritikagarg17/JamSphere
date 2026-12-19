from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

MAX_NOTE = 1000  # the longest note core-api's loader accepts

Id = Annotated[str, StringConstraints(min_length=1, max_length=40)]
Note = Annotated[str, StringConstraints(min_length=1, max_length=MAX_NOTE)]


class RewriteRequest(BaseModel):
    """One note from core-api's notes file. Never the visitor's question."""
    model_config = ConfigDict(extra="forbid")
    id: Id
    note: Note


Status = Literal["ok", "disabled", "cap", "timeout", "error", "rejected"]


class RewriteResponse(BaseModel):
    status: Status
    rewrite: str | None = None
