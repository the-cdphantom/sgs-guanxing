// Only IDs are persisted. Drive links are opened explicitly and never polled.
export const updateChoices = [
  { id: "github", label: "GitHub" },
  { id: "baidu", label: "百度网盘", url: "https://pan.baidu.com/s/1LGDyKzEU2cPie4QM62hJ7g?pwd=guhp" },
  { id: "quark", label: "夸克网盘", url: "https://pan.quark.cn/s/7c1c4c7bf4c8?pwd=nkFa" },
];

export function updateChoice(id) {
  return updateChoices.find(choice => choice.id === id) || updateChoices[0];
}
