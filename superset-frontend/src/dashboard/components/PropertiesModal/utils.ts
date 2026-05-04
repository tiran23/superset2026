export function getBase64(file): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const { result } = reader;
      // Remove prefix
      if (typeof result === 'string') {
        const base64String = result.replace(/^data:image\/\w+;base64,/, '');
        resolve(base64String);
      } else {
        reject(new Error('Invalid format'));
      }
    };
    reader.onerror = error => reject(error);
  });
}

export function isImageFromAPI(str) {
  return typeof str === 'string' && str.startsWith('/api/v1/');
}
