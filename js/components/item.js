import { path } from "./character.js";
import { ITEMS } from "../data/items.js";

export const itemImg = (k) =>
  '<img src="' +
  path("item", ITEMS[k] + ".png") +
  '" alt="" draggable="false">';
