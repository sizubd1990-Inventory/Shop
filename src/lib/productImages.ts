export interface Product3DAsset {
  src: string;
  label: string;
  accent: string;
  /** Subtle CSS tint when differentiating color variants (e.g., Green vs Blue HDPE coil) */
  tintClass?: string;
}

const ASSETS = {
  powerTools: '/src/assets/images/prod3d_power_tools_1798653889455.jpg',
  handTools: '/src/assets/images/prod3d_hand_tools_1798653889050.jpg',
  paints: '/src/assets/images/prod3d_paints_chemicals_1798653890437.jpg',
  electrical: '/src/assets/images/prod3d_electrical_1798653890460.jpg',
  hdpeCoil: '/src/assets/images/prod3d_hdpe_coil_pipe_1798653889797.jpg',
  upvcPlumbing: '/src/assets/images/prod3d_upvc_pipe_plumbing_1798653890302.jpg',
} as const;

export const SHOWCASE_3D_CATEGORIES: Array<{
  title: string;
  titleBn: string;
  category: string;
  src: string;
  accent: string;
}> = [
  {
    title: 'Power Tools',
    titleBn: 'পাওয়ার টুলস',
    category: 'Power Tools',
    src: ASSETS.powerTools,
    accent: '#1D4ED8',
  },
  {
    title: 'HDPE Coil Pipes',
    titleBn: 'HDPE কয়েল পাইপ',
    category: 'HDPE Coil Pipe Double Layer',
    src: ASSETS.hdpeCoil,
    accent: '#0284C7',
  },
  {
    title: 'uPVC Pipes & Filters',
    titleBn: 'uPVC পাইপ ও ফিল্টার',
    category: 'uPVC Pipe 110mm',
    src: ASSETS.upvcPlumbing,
    accent: '#0D9488',
  },
  {
    title: 'Hand Tools & Locks',
    titleBn: 'হ্যান্ড টুলস ও তালা',
    category: 'Hand Tools',
    src: ASSETS.handTools,
    accent: '#0F5132',
  },
  {
    title: 'Paints & Chemicals',
    titleBn: 'রং ও কেমিক্যাল',
    category: 'Paints & Chemicals',
    src: ASSETS.paints,
    accent: '#059669',
  },
  {
    title: 'Electrical & Cables',
    titleBn: 'ইলেকট্রিক্যাল ও ক্যাবল',
    category: 'Electrical',
    src: ASSETS.electrical,
    accent: '#D97706',
  },
];

/**
 * Resolves a matching studio 3D product render for any product in the catalog.
 */
export function getProduct3dImage(category: string = '', name: string = ''): Product3DAsset {
  const cat = category.toLowerCase();
  const nm = name.toLowerCase();
  const combined = `${cat} ${nm}`;

  if (combined.includes('hdpe') || combined.includes('coil pipe') || combined.includes('d/layer')) {
    const isGreen = nm.includes('green');
    const isBlue = nm.includes('blue');
    return {
      src: ASSETS.hdpeCoil,
      label: isGreen ? 'HDPE Coil (Green)' : isBlue ? 'HDPE Coil (Blue)' : 'HDPE Coil Pipe',
      accent: isGreen ? '#059669' : '#0284C7',
      tintClass: isGreen
        ? 'ring-emerald-500/25'
        : isBlue
          ? 'ring-sky-500/25'
          : undefined,
    };
  }

  if (
    combined.includes('upvc') ||
    combined.includes('pvc') ||
    combined.includes('filter') ||
    combined.includes('plumbing') ||
    combined.includes('sanitary') ||
    combined.includes('valve') ||
    combined.includes('pipe') ||
    combined.includes('elbow') ||
    combined.includes('tap')
  ) {
    return {
      src: ASSETS.upvcPlumbing,
      label: combined.includes('filter') ? 'uPVC Filter Pipe' : 'uPVC Pipe & Sanitary',
      accent: '#0D9488',
    };
  }

  if (
    combined.includes('power tool') ||
    combined.includes('drill') ||
    combined.includes('grinder') ||
    combined.includes('saw') ||
    combined.includes('cutter') ||
    combined.includes('blower') ||
    combined.includes('welding') ||
    combined.includes('hammer drill')
  ) {
    return {
      src: ASSETS.powerTools,
      label: 'Power Tools',
      accent: '#1D4ED8',
    };
  }

  if (
    combined.includes('paint') ||
    combined.includes('chemical') ||
    combined.includes('emulsion') ||
    combined.includes('enamel') ||
    combined.includes('primer') ||
    combined.includes('thinner') ||
    combined.includes('putty') ||
    combined.includes('brush') ||
    combined.includes('roller') ||
    combined.includes('sealant') ||
    combined.includes('glue')
  ) {
    return {
      src: ASSETS.paints,
      label: 'Paints & Chemicals',
      accent: '#059669',
    };
  }

  if (
    combined.includes('electrical') ||
    combined.includes('cable') ||
    combined.includes('wire') ||
    combined.includes('mcb') ||
    combined.includes('switch') ||
    combined.includes('socket') ||
    combined.includes('led') ||
    combined.includes('floodlight') ||
    combined.includes('bulb') ||
    combined.includes('breaker')
  ) {
    return {
      src: ASSETS.electrical,
      label: 'Electrical',
      accent: '#D97706',
    };
  }

  return {
    src: ASSETS.handTools,
    label: 'Hardware & Tools',
    accent: '#0F5132',
  };
}
