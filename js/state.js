export function createInitialState() {
  return {
    mode: 'draw', // 'draw' | 'edit'
    unit: 'cm',
    vertices: [],
    closed: false,

    // Camera (world-to-screen transform)
    camera: {
      x: 0,
      y: 0,
      zoom: 1,
    },

    // Pointer state
    pointerScreen: { x: 0, y: 0 },
    pointerWorld: { x: 0, y: 0 },
    pointerInside: false,

    // Interaction state
    hoveredVertex: -1,
    hoveredCell: null,
    dragVertex: -1,
    dragVertexLastWorld: null,
    isPanning: false,
    panStartScreen: { x: 0, y: 0 },
    panStartCamera: { x: 0, y: 0 },

    // Territory cells & boundary visualization
    territory: { cells: [], edges: [] },
    invalidPreview: false,

    // Display options
    showGrid: true,
    snapGrid: false,
    showArm: true,
    showTerritory: true,

    // Smooth visual state driven by game loop
    pulsePhase: 0,
    armTarget: { x: 0, y: 0 },
    wheelAnglePole: 0,
    wheelAngleTracer: 0,
    wheelSpinVelocity: 0,
    manualGoal: null, // set when steering tracer via keyboard
    particles: [],
    currentLevelIndex: 0,
    spotlightAngle: 0,
    obstacleTime: 0,
    counterweights: [],
    lastMatched: false,
    challengeStarted: false,
    challengeCompleted: false,
    challengeFailed: false,
    elapsedSeconds: 0,
    attempts: 0,
    durability: 100,
  };
}

export function screenToWorld(state, sx, sy, viewWidth, viewHeight) {
  return {
    x: (sx - viewWidth * 0.5) / state.camera.zoom + state.camera.x,
    y: (sy - viewHeight * 0.5) / state.camera.zoom + state.camera.y,
  };
}

export function worldToScreen(state, wx, wy, viewWidth, viewHeight) {
  return {
    x: (wx - state.camera.x) * state.camera.zoom + viewWidth * 0.5,
    y: (wy - state.camera.y) * state.camera.zoom + viewHeight * 0.5,
  };
}
