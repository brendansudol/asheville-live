// Node launchers, local utilities and tests only. React gets a projected catalog.
import { loadWall } from "./config";
import { createDirectory } from "../lib/directory";
import { withSharing } from "../lib/sharing";

export const settings = loadWall(process.env);
export const { cameras, byId, filterCameras, parseFilters, fromLocation, townRoads, shareOptions } =
  withSharing(createDirectory(settings));
