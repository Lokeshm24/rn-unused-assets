import React from "react";
import { Image } from "react-native";
import hero from "./assets/hero.jpg";
import { useFonts } from "expo-font";
import Flag from "./src/Flag";

export default function App() {
  const [ok] = useFonts({ "Inter-Bold": require("./assets/fonts/Inter-Bold.ttf") });
  const ding = require("./assets/sounds/ding.mp3");
  const logo = require("./assets/logo.png");
  const font = { fontFamily: "Platform" };
  const who = "avatar";
  return null;
}
