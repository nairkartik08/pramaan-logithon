"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

interface SafeHtmlProps {
  position?: [number, number, number] | THREE.Vector3;
  center?: boolean;
  style?: React.CSSProperties;
  className?: string;
  children?: React.ReactNode;
}

/**
 * React 19-safe replacement for `@react-three/drei`'s `<Html>` overlay.
 * Creates a single overlay container + React root per mount (never on resize)
 * and defers `root.unmount()` out of React's commit/render phase.
 */
export function SafeHtml({
  position = [0, 0, 0],
  center = false,
  style,
  className,
  children,
}: SafeHtmlProps) {
  const { gl, camera, scene, size } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const elRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<Root | null>(null);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const prevPosRef = useRef<[number, number]>([-9999, -9999]);
  const worldPos = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const target = gl.domElement.parentNode;
    if (!target || !groupRef.current) return;

    const el = document.createElement("div");
    elRef.current = el;

    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    worldPos.setFromMatrixPosition(groupRef.current.matrixWorld);
    worldPos.project(camera);
    const { width, height } = sizeRef.current;
    const x = worldPos.x * (width / 2) + width / 2;
    const y = -worldPos.y * (height / 2) + height / 2;
    prevPosRef.current = [x, y];

    el.style.cssText = `position:absolute;top:0;left:0;transform:translate3d(${x}px,${y}px,0);transform-origin:0 0;pointer-events:none;`;
    target.appendChild(el);

    const root = createRoot(el);
    rootRef.current = root;

    return () => {
      rootRef.current = null;
      elRef.current = null;
      // Defer unmount to a clean macrotask, then remove the container node
      setTimeout(() => {
        try {
          root.unmount();
        } finally {
          el.remove();
        }
      }, 0);
    };
  }, [gl, scene, camera, worldPos]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.render(
      <div
        className={className}
        style={{
          position: "absolute",
          transform: center ? "translate3d(-50%,-50%,0)" : "none",
          ...style,
        }}
      >
        {children}
      </div>
    );
  });

  useFrame(() => {
    const el = elRef.current;
    if (!el || !groupRef.current) return;
    camera.updateMatrixWorld();
    groupRef.current.updateWorldMatrix(true, false);
    worldPos.setFromMatrixPosition(groupRef.current.matrixWorld);
    worldPos.project(camera);
    const { width, height } = sizeRef.current;
    const x = worldPos.x * (width / 2) + width / 2;
    const y = -worldPos.y * (height / 2) + height / 2;
    if (
      Math.abs(prevPosRef.current[0] - x) > 0.25 ||
      Math.abs(prevPosRef.current[1] - y) > 0.25
    ) {
      el.style.transform = `translate3d(${x}px,${y}px,0)`;
      prevPosRef.current = [x, y];
    }
  });

  return <group ref={groupRef} position={position} />;
}
