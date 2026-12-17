from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

Group = Literal["kids", "seniors", "couple", "friends", "solo"]
# Bounds well above the real data (ids up to 50 characters, descriptions up to about 300).
Id = Annotated[str, StringConstraints(min_length=1, max_length=100)]
Word = Annotated[str, StringConstraints(max_length=80)]
Name = Annotated[str, StringConstraints(max_length=200)]
MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")


class Candidate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: Id
    name: Name
    category: list[Word] = Field(default=[], max_length=20)
    tags: list[Word] = Field(default=[], max_length=50)
    description: Annotated[str, StringConstraints(max_length=5000)] = ""
    kid_friendly: bool | None = None
    senior_friendly: bool | None = None
    iconic: bool = False
    local_favorite: bool = False
    hidden_gem: bool = False


class RecommendRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    interests: list[Word] = Field(default=[], max_length=20)
    group: list[Group] = Field(default=[], max_length=5)
    month: Annotated[str, StringConstraints(max_length=20)] | None = None
    exclude_ids: list[Id] = Field(default=[], max_length=1000)
    candidates: list[Candidate] = Field(max_length=1000)

    @field_validator("month")
    @classmethod
    def _month(cls, v):
        if v is None:
            return v
        key = v.strip().lower()[:3]
        if key not in MONTHS:
            raise ValueError(f"unknown month '{v}'")
        return key

    @model_validator(mode="after")
    def _unique_ids(self):
        ids = [c.id for c in self.candidates]
        if len(ids) != len(set(ids)):
            raise ValueError("candidate ids must be unique")
        return self


class Result(BaseModel):
    id: str
    score: float
    matched_terms: list[str]


class RecommendResponse(BaseModel):
    results: list[Result]
