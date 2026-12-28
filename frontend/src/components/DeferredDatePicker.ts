import { defineAsyncComponent } from "vue";

export const loadCalendar = () =>
  import("ant-design-vue/es/date-picker").then(({ default: picker }) => picker);

export const ADatePicker = defineAsyncComponent({
  loader: loadCalendar,
  suspensible: false,
});
