import pygame
from game.combat import ATTACKS, Fighter


def test_attack_requires_cooldown():
    pygame.init()
    fighter = Fighter(20, 150)
    assert fighter.start_attack("punch")
    assert not fighter.start_attack("kick")
    pygame.quit()


def test_block_reduces_damage():
    pygame.init()
    attacker = Fighter(20, 150)
    defender = Fighter(50, 150)
    defender.blocking = True
    defender.facing = -1
    attacker.facing = 1
    attacker.start_attack("kick")
    attacker.attack_elapsed = ATTACKS["light_kick"]["startup"]
    assert attacker.apply_attack(defender)
    assert defender.health == 98
    pygame.quit()


def test_attack_hitbox_is_inactive_during_startup_and_only_hits_once():
    pygame.init()
    attacker = Fighter(20, 150)
    defender = Fighter(50, 150)
    attacker.start_attack("light_punch")
    assert attacker.attack_hitbox() is None
    attacker.attack_elapsed = ATTACKS["light_punch"]["startup"]
    assert attacker.apply_attack(defender)
    health_after_hit = defender.health
    assert not attacker.apply_attack(defender)
    assert defender.health == health_after_hit
    pygame.quit()


def test_ultimate_requires_energy_and_spends_it():
    fighter = Fighter(20, 150)
    assert not fighter.start_attack("ultimate")
    fighter.ultimate_energy = 100
    assert fighter.start_attack("ultimate")
    assert fighter.ultimate_energy == 0


def test_special_attack_obeys_cooldown():
    fighter = Fighter(20, 150)
    assert fighter.start_attack("special")
    fighter.attack = None
    fighter.attack_cooldown = 0
    assert not fighter.start_attack("special")
