import { renderAllFeatures, setupHubSearch } from "./hub-render.js";
import { setupCommandPalette } from "./command-palette.js";

renderAllFeatures(document);
setupHubSearch(document);
setupCommandPalette(document);
