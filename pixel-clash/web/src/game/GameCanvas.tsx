import { useEffect, useRef } from "react";
import Phaser from "phaser";
import type { Socket } from "socket.io-client";
import { PixelClashScene } from "./PixelClashScene";

type GameMode = "solo" | "adventure" | "training" | "online";
type Cosmetics = {
  primary: string;
  accent: string;
  skin: string;
  hair: string;
  hairStyle: "short" | "spiky" | "long";
  headband: boolean;
  height: number;
  pants: string;
  shoes: string;
  outfitStyle: "classic" | "jacket" | "armor";
  pantsStyle: "trousers" | "shorts";
  mask: boolean;
  gloves: boolean;
};
type GameProfile = {
  quality: "LOW" | "MEDIUM" | "HIGH";
  difficulty: "EASY" | "NORMAL" | "HARD";
  cameraZoom: "near" | "normal" | "wide";
  cameraMode: "follow" | "combat" | "wide";
};
type DropDownKey = "X" | "C" | "ARROWDOWN";

export default function GameCanvas({
  mode, characterId, cosmetics, dropDownKey, stage, socket, initialMatch, seat, quality, difficulty, cameraZoom, cameraMode, onResult,
}: {
  mode: GameMode;
  characterId: string;
  cosmetics: Cosmetics;
  dropDownKey: DropDownKey;
  stage: number;
  socket: Socket | null;
  initialMatch: any;
  seat: number | null;
  quality: GameProfile["quality"];
  difficulty: GameProfile["difficulty"];
  cameraZoom: GameProfile["cameraZoom"];
  cameraMode: GameProfile["cameraMode"];
  onResult: (winner: number | null) => void;
}) {
  const parent = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<PixelClashScene | null>(null);
  const callbackRef = useRef(onResult);
  callbackRef.current = onResult;

  useEffect(() => {
    if (!parent.current) return;
    const scene = new PixelClashScene({
      mode, characterId, cosmetics, dropDownKey, stage, socket, initialMatch, seat: seat ?? 0, quality, difficulty,
      cameraZoom, cameraMode, onResult: (winner) => callbackRef.current(winner),
    });
    sceneRef.current = scene;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: parent.current,
      width: 960,
      height: 540,
      backgroundColor: "#101523",
      pixelArt: true,
      roundPixels: true,
      render: { antialias: false, pixelArt: true },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene,
    });
    return () => {
      sceneRef.current = null;
      scene.dispose();
      game.destroy(true);
    };
  }, [mode, characterId, JSON.stringify(cosmetics), dropDownKey, stage, socket, seat, quality, difficulty, cameraZoom, cameraMode]);

  const touch = (key: string, value: boolean) => sceneRef.current?.setTouchInput(key, value);
  const touchButton = (label: string, key: string, action = key) => (
    <button
      key={key}
      onPointerDown={(event) => { event.preventDefault(); touch(action, true); }}
      onPointerUp={() => touch(action, false)}
      onPointerLeave={() => touch(action, false)}
      onPointerCancel={() => touch(action, false)}
    >{label}</button>
  );
  return (
    <div className="game-frame">
      <div className="phaser-host" ref={parent} />
      <div className="touch-controls">
        <div className="touch-cluster">
          {touchButton("←", "left")}{touchButton("→", "right")}
          {touchButton("J", "punch", "lightPunch")}{touchButton("K", "heavy", "heavyPunch")}
        </div>
        <div className="touch-cluster">
          {touchButton("W", "jump")}{touchButton("DROP", "dropDown")}{touchButton("GUARD", "block")}
          {touchButton("KICK", "kick")}{touchButton("U", "special")}
        </div>
        <div className="touch-skills">
          {touchButton("RUSH", "shadowRush")}
          {touchButton("ULT", "ultimate")}
          {touchButton("P", "secondarySpecial")}
          {touchButton("BLAST", "spiritBlast")}
          {touchButton("SKY", "skyBreaker")}
        </div>
      </div>
    </div>
  );
}
