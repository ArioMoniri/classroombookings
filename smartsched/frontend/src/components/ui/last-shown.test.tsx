/** A closing panel keeps its content: callers render nothing once their item is null, which left an empty panel sliding away. */
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { LastShown, PanelOpenProvider } from "./last-shown";

const Panel = ({ item }: { item: string | null }) => (
  <PanelOpenProvider open={item !== null}>
    <LastShown>{item ? <p>{item}</p> : null}</LastShown>
  </PanelOpenProvider>
);

it("keeps the last item while closing, and shows the next one at once", () => {
  const { rerender } = render(<Panel item="B 202" />);
  rerender(<Panel item="A 101" />);
  expect(screen.getByText("A 101")).toBeInTheDocument();
  rerender(<Panel item={null} />);
  expect(screen.getByText("A 101")).toBeInTheDocument();
  rerender(<Panel item="C 205" />);
  expect(screen.getByText("C 205")).toBeInTheDocument();
  expect(screen.queryByText("A 101")).toBeNull();
});

it("a panel without a controlled state follows its children", () => {
  const Free = ({ text }: { text: string }) => <PanelOpenProvider open={undefined}><LastShown>{text}</LastShown></PanelOpenProvider>;
  const { rerender, container } = render(<Free text="one" />);
  rerender(<Free text="two" />);
  expect(container).toHaveTextContent("two");
});
