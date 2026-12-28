import { createApp } from "vue";
import App from "./App.vue";
import router from "./router";
import {
  AutoComplete,
  Avatar,
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  Pagination,
  Rate,
  Select,
  Slider,
  Switch,
  Tooltip,
  message,
} from "ant-design-vue";
import "./styles/theme-variables.scss";
import "./styles/tokens.scss";
import "./styles/fonts.scss";
import "./styles/animations.scss";
import "ant-design-vue/dist/reset.css";
import "./styles/forms.scss";
import "./styles/scroll-lock.scss";
import "./styles/feedback-overlays.scss";
import { createPinia } from "pinia";

const app = createApp(App);
const pinia = createPinia();

for (const component of [
  AutoComplete,
  Avatar,
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  Pagination,
  Rate,
  Select,
  Slider,
  Switch,
  Tooltip,
]) {
  app.use(component);
}

app.use(pinia);
app.use(router);

message.config({
  maxCount: 3,
  // Спека тостов: 4с на обычный тост (у ant по умолчанию 3с)
  duration: 4,
});

app.mount("#app");

if (
  import.meta.env.DEV &&
  new URLSearchParams(location.search).has("perf") &&
  typeof PerformanceObserver !== "undefined"
) {
  void import("./dev/localPerformance").then((m) =>
    m.installLocalPerformance()
  );
}
