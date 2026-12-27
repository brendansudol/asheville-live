// This must run before loading the Node directory or any driver.
import { testWall } from "./fixtures";
import { registerWall } from "../src/data/runtime";
import { validateWall } from "../src/data/config";

delete process.env.AVL_WALL_CONFIG_FILE;
process.env.AVL_WALL_CONFIG = JSON.stringify(testWall);
registerWall(validateWall(testWall));
