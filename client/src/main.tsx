import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'

function Preview() {
  return <main style={{ height: '100dvh', background: '#e5f0ef' }} aria-label="스포츠 라운지">
    <Canvas camera={{ position: [5, 5, 6] }} onCreated={({ camera }) => camera.lookAt(0, 0, 0)}>
      <ambientLight intensity={1.4} />
      <directionalLight position={[5, 7, 4]} intensity={2} />
      <mesh><boxGeometry args={[4, 0.4, 3]} /><meshStandardMaterial color="#579a69" /></mesh>
    </Canvas>
  </main>
}

createRoot(document.getElementById('root')!).render(<Preview />)
