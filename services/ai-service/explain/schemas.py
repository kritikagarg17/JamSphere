from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from . import config

Id = Annotated[str, StringConstraints(min_length=1, max_length=100)]
Name = Annotated[str, StringConstraints(max_length=200)]
Note = Annotated[str, StringConstraints(min_length=1, max_length=config.MAX_NOTE)]


class StopNote(BaseModel):
    """One stop's own data: its id, its name and the reason core-api wrote from the place data."""
    model_config = ConfigDict(extra="forbid")
    id: Id
    name: Name
    note: Note


class ExplainRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stops: list[StopNote] = Field(min_length=1, max_length=config.MAX_STOPS)


Status = Literal["ok", "disabled", "cap", "timeout", "error", "rejected"]


class ExplainResponse(BaseModel):
    status: Status
    rewrites: dict[str, str] = {}
