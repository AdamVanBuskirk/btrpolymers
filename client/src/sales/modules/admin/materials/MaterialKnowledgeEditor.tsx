import React from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { JSONContent } from '@tiptap/core';
export default function MaterialKnowledgeEditor({initial,onChange,disabled}:{initial:JSONContent;onChange:(doc:JSONContent)=>void;disabled:boolean}) {
 const editor=useEditor({extensions:[StarterKit],content:initial,onUpdate:({editor})=>onChange(editor.getJSON())});
 React.useEffect(()=>{editor?.setEditable(!disabled);},[editor,disabled]);
 if(!editor) return null;
 const buttons=[['Bold',()=>editor.chain().focus().toggleBold().run()],['Italic',()=>editor.chain().focus().toggleItalic().run()],['Heading',()=>editor.chain().focus().toggleHeading({level:2}).run()],['Bullets',()=>editor.chain().focus().toggleBulletList().run()],['Numbered list',()=>editor.chain().focus().toggleOrderedList().run()],['Undo',()=>editor.chain().focus().undo().run()],['Redo',()=>editor.chain().focus().redo().run()]] as const;
 return <div className="knowledge-editor"><div className="knowledge-toolbar">{buttons.map(([label,action])=><button type="button" key={label} disabled={disabled} onClick={action}>{label}</button>)}</div><EditorContent editor={editor}/></div>;
}
