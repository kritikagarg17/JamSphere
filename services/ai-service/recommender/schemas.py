from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Group = Literal["kids", "seniors", "couple", "friends", "solo"]
MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")


class Candidate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(min_length=1)
    name: str
    category: list[str] = []
    tags: list[str] = []
    description: str = ""
    kid_friendly: bool | None = None
    senior_friendly: bool | None = None
    iconic: bool = False
    local_favorite: bool = False
    hidden_gem: bool = False


class RecommendRequest(BaseModel):
    interests: list[str] = Field(default=[], max_length=20)
    group: list[Group] = []
    month: str | None = None
    exclude_ids: list[str] = []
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
