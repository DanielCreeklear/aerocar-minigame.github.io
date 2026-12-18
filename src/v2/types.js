/**
 * @typedef {"X" | "Z"} AeroMode
 * @typedef {"asphalt" | "kerb" | "runoff"} SurfaceType
 * @typedef {"asphalt" | "bridge" | "tunnel"} TrackZoneSurface
 * @typedef {"menu" | "countdown" | "racing" | "paused" | "finished"} SessionPhase
 *
 * @typedef {Object} InputCommand
 * @property {number} steering - [-1, 1]
 * @property {number} throttle - [0, 1]
 * @property {number} brake - [0, 1]
 * @property {boolean} boost
 * @property {AeroMode} aeroMode
 *
 * @typedef {Object} Vec3
 * @property {number} x
 * @property {number} y
 * @property {number} z
 *
 * @typedef {Object} TrackSample
 * @property {number} s
 * @property {number} index
 * @property {Vec3} position
 * @property {Vec3} tangent
 * @property {Vec3} right
 * @property {Vec3} normal
 * @property {number} curvature
 * @property {number} width
 * @property {number} kerbLeft
 * @property {number} kerbRight
 * @property {number} runoffLeft
 * @property {number} runoffRight
 * @property {TrackZoneSurface} surface
 * @property {1 | 2 | 3} sector
 *
 * @typedef {Object} VehicleState
 * @property {string} id
 * @property {string} name
 * @property {string} number
 * @property {string} teamId
 * @property {boolean} isPlayer
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 * @property {number} vx
 * @property {number} vz
 * @property {number} speed
 * @property {number} steerInput
 * @property {number} steerAngle
 * @property {number} slipAngle
 * @property {number} pitch
 * @property {number} roll
 * @property {number} wheelSpin
 * @property {number} gear
 * @property {number} rpmRatio
 * @property {number} downshiftPopTimer
 * @property {number} brakeHeat
 * @property {number} apexXFlashTimer
 * @property {number} [nearMissTimer]
 * @property {number} s
 * @property {number} d
 * @property {SurfaceType} surfaceType
 * @property {TrackZoneSurface} trackSurface
 * @property {1 | 2 | 3} sector
 * @property {number} kerbIntensity
 * @property {number} ersEnergy
 * @property {AeroMode} aeroMode
 * @property {boolean} isBraking
 * @property {boolean} isBoosting
 * @property {boolean} isHarvesting
 * @property {boolean} overtakeReady
 * @property {number} mgukLoad
 * @property {boolean} slipstreamActive
 * @property {number} wallHitTimer
 * @property {number} carHitTimer
 * @property {number} lap
 * @property {number | null} lastLapTime
 * @property {number | null} bestLapTime
 * @property {boolean} finished
 * @property {number} finishOrder
 * @property {number} [positionRank]
 * @property {number} [gapAhead]
 * @property {number} [gapToLeader]
 *
 * @typedef {Object} SectorSplit
 * @property {1 | 2 | 3} sector
 * @property {number} time
 * @property {number | null} delta
 * @property {"purple" | "gold" | "red"} badge
 *
 * @typedef {Object} GhostPose
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 * @property {number} s
 *
 * @typedef {Object} SimulationEvent
 * @property {"wall_hit" | "lap_completed" | "car_finished" | "sector_split"} type
 *
 * @typedef {Object} RaceState
 * @property {Object} track
 * @property {VehicleState[]} cars
 * @property {VehicleState} player
 * @property {VehicleState[]} standings
 * @property {number} totalLaps
 * @property {number} elapsedTime
 * @property {SectorSplit | null} [lastSectorSplit]
 * @property {number} [sectorBannerTimer]
 * @property {GhostPose | null} [ghostSample]
 * @property {SimulationEvent[]} [events]
 *
 * @typedef {Object} UserSettings
 * @property {string} teamId
 * @property {boolean} muted
 * @property {"chase" | "hood"} cameraMode
 *
 * @typedef {Object} TrackRecord
 * @property {number | null} bestLapSeconds
 * @property {number} racesCompleted
 * @property {number} wins
 */
export {};
