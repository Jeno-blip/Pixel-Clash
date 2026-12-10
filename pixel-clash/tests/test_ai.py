from game.combat import Fighter
from game.ai import AIController


def test_ai_reacts_and_approaches():
    player = Fighter(20, 150)
    enemy = Fighter(300, 150, ai=True)
    ai = AIController(enemy, "NORMAL")
    ai.update(1.0, player)
    assert enemy.vx != 0 or ai.state == "attack"
