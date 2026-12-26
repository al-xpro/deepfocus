export const sceneConfig = {
  colors: {
    lightDay: 0xf7fbff,
    lightTwilight: 0xffa264,
    lightNight: 0x6d86c2,
    sunDay: 0xfff3cf,
    sunTwilight: 0xff8f4b,
    sunNight: 0x9db3f7,
  },
  exposure: {
    day: 0.3,
    twilight: 0.2,
    night: 0.2,
  },
  clouds: {
    dayCoverage: 0,
    twilightCoverage: 0,
    nightCoverage: 0,
    elevation: 0.56,
  },
} as const
