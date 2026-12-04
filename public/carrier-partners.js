export const carriers = {
  Amazon: {color:'#ffb96a', dash:[]},
  Hermes: {color:'#c986ff', dash:[7, 5]},
  GLS: {color:'#75c7ff', dash:[13, 5]},
  DPD: {color:'#ff8394', dash:[3, 5]},
  DHL: {color:'#ffcd38'},
};

export const deliveryPartners = Object.keys(carriers).filter(brand => carriers[brand].dash);
