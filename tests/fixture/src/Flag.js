export default function Flag({ code }) {
  return <Image source={require(`../assets/flags/${code}.png`)} />;
}

export function Tab({ name }) {
  return require("../assets/tabs/tab-" + name + ".png");
}
