namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>File không đọc được hoặc sai cấu trúc; message hiển thị cho người dùng.</summary>
public sealed class InvalidDatasetFileException(string message) : Exception(message);
