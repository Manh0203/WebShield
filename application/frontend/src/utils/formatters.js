export const formatTime = (isoString) => {
  try {
    const d = new Date(isoString);
    return (
      d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
      ' · ' +
      d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })
    );
  } catch {
    return isoString;
  }
};

export const formatChartBucket = (isoOrLabel) => {
  if (!isoOrLabel || !isoOrLabel.includes('T')) return isoOrLabel;
  try {
    const d = new Date(isoOrLabel);
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return isoOrLabel;
  }
};

export const getSeverityStyle = (severity, theme) => {
  const s = (severity || '').toLowerCase();
  if (s === 'high') {
    return {
      backgroundColor: theme.vermilionSoft,
      color: theme.vermilion,
      borderColor: theme.vermilionBorder,
    };
  }
  if (s === 'medium') {
    return {
      backgroundColor: theme.ochreSoft,
      color: theme.ochre,
      borderColor: theme.ochreBorder,
    };
  }
  return {
    backgroundColor: theme.recessed,
    color: theme.inkMuted,
    borderColor: theme.border,
  };
};

export const getActionMeta = (action, theme) => {
  const a = (action || '').toLowerCase();
  if (a === 'blocked' || a === 'block') {
    return {
      style: {
        backgroundColor: theme.vermilionSoft,
        color: theme.vermilion,
        borderColor: theme.vermilionBorder,
      },
      label: 'BLOCKED',
    };
  }
  if (a === 'challenged' || a === 'delayed' || a === 'detected' || a === 'rate_limit') {
    return {
      style: {
        backgroundColor: theme.ochreSoft,
        color: theme.ochre,
        borderColor: theme.ochreBorder,
      },
      label: a.toUpperCase(),
    };
  }
  return {
    style: {
      backgroundColor: theme.forestSoft,
      color: theme.forest,
      borderColor: theme.forestBorder,
    },
    label: 'ALLOWED',
  };
};
