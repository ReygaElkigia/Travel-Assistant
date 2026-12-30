/** HP dan tablet: baterai dan kartu grafisnya terbatas, jadi gambarnya dibuat lebih hemat. */
export const isPhone = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse), (max-width: 767px)").matches;
