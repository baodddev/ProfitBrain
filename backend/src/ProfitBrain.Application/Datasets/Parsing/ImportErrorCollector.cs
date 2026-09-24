using ProfitBrain.Domain.Datasets;

namespace ProfitBrain.Application.Datasets.Parsing;

/// <summary>Đếm mọi lỗi nhưng chỉ giữ tối đa <c>maxStored</c> lỗi đầu để báo cáo không phình to.</summary>
public sealed class ImportErrorCollector(int maxStored = DatasetLimits.MaxStoredErrors)
{
    private readonly List<RowError> _errors = [];

    public int Total { get; private set; }

    public bool HasErrors => Total > 0;

    public void Add(RowError error)
    {
        Total++;
        if (_errors.Count < maxStored)
            _errors.Add(error);
    }

    public ImportErrorReport ToReport() => new(Total, null, _errors.ToList());
}
