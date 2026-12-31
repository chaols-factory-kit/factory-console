import { createTheme, Drawer, HoverCard, Menu, Modal, Popover, Tooltip } from "@mantine/core";

// 一份主題。元件不各自寫顏色，都吃這一份。
// Mantine 的轉場動畫關掉：畫面不該有會變的區域（容許清單維持空）。
// Transition 本身不能設預設值，所以在會用它的元件上把 transitionProps 的 duration 設成 0。
const noTransition = { transitionProps: { duration: 0 } };

export const theme = createTheme({
  primaryColor: "blue",
  defaultRadius: "sm",
  fontFamily: "system-ui, -apple-system, 'Noto Sans TC', 'PingFang TC', sans-serif",
  // 畫面上生效的是 styles.css 裡的 --mantine-h*-font-weight（Providers 不在執行時插 CSS 變數）。兩邊一起改。
  headings: { fontWeight: "400" },
  components: {
    Popover: Popover.extend({ defaultProps: noTransition }),
    Tooltip: Tooltip.extend({ defaultProps: noTransition }),
    Menu: Menu.extend({ defaultProps: noTransition }),
    Modal: Modal.extend({ defaultProps: noTransition }),
    Drawer: Drawer.extend({ defaultProps: noTransition }),
    HoverCard: HoverCard.extend({ defaultProps: noTransition }),
  },
});
