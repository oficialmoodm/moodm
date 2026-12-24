// app version sourced from package.json and vite compile-time define
import pkg from "../../../package.json";

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : pkg.version || "15.0.4";

export const APP_CODENAME = "PULSE";
export const APP_DISPLAY_VERSION = `${APP_VERSION} ${APP_CODENAME}`;
