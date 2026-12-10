from dataclasses import dataclass


@dataclass
class Settings:
    master_volume: int = 70
    difficulty: str = "NORMAL"
